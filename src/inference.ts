import { AutoModelForCausalLM, AutoProcessor, AutoTokenizer, Gemma4ForConditionalGeneration, InterruptableStoppingCriteria, ModelRegistry, env } from '@huggingface/transformers';
import { StructuredOutputProcessor } from '@huggingface/transformers-structured-output';
import { BRAINS } from './brains';
import type { Brain } from './brains';
import { Game } from './game';
import type { Reply, Request } from './protocol';
import { takeTurn } from './turn';
import type { Player } from './turn';

const options = { device: 'webgpu', dtype: 'q4f16' } as const;
const registry = (brain: Brain) => ({ ...options, include_tokenizer: true, include_processor: brain === 'gemma' });
const errorText = (error: unknown) => error instanceof Error ? error.message : String(error);
const isGPU = (message: string) => /gpu|device lost|memory|allocat/i.test(message);
const wasm = env.backends.onnx.wasm;
if (wasm) {
  wasm.proxy = false;
  wasm.numThreads = 1;
}
// Loading temporarily changes a shared Transformers.js setting.
let queue = Promise.resolve();

export function createInference(onReply: (reply: Reply) => void) {
  const loaded = new Map<Brain, Player>();
  const turns = new Map<number, AbortController>();
  let closed = false;
  const send = (reply: Reply) => { if (!closed) onReply(reply); };

  async function checkCache(brain: Brain) {
    const repo = BRAINS[brain].repo;
    const cached = loaded.has(brain) || await ModelRegistry.is_cached(repo, registry(brain));
    let bytes: number | undefined;
    if (!cached) {
      try {
        const { files } = await ModelRegistry.is_cached_files(repo, registry(brain));
        const sizes = await Promise.all(files.filter(file => !file.cached).map(file => ModelRegistry.get_file_metadata(repo, file.file)));
        if (sizes.every(file => file.size !== undefined)) bytes = sizes.reduce((sum, file) => sum + (file.size ?? 0), 0);
      } catch { /* Consent still works when the Hub cannot estimate size. */ }
    }
    send({ type: 'cache', brain, cached, bytes });
  }

  async function dispose(brain: Brain) {
    const player = loaded.get(brain);
    if (!player) return;
    loaded.delete(brain);
    await player.model.dispose();
    send({ type: 'disposed', brain });
  }

  async function load(brain: Brain, single: boolean, approved = false) {
    if (single) for (const previous of loaded.keys()) if (previous !== brain) await dispose(previous);
    const existing = loaded.get(brain);
    if (existing) return existing;
    if (!navigator.gpu || !await navigator.gpu.requestAdapter()) throw new Error('WebGPU is unavailable. Try a browser with WebGPU enabled.');
    const repo = BRAINS[brain].repo;
    // Recheck before a cache-only load. Cache Storage can be cleared between checks.
    const localOnly = !approved;
    if (localOnly && !await ModelRegistry.is_cached(repo, registry(brain))) throw new Error('This brain needs download approval before it can load.');
    const local = { local_files_only: localOnly };
    // The Hub requires allowLocalModels for local_files_only, even on a browser cache hit.
    const previous = env.allowLocalModels;
    if (localOnly) env.allowLocalModels = true;
    try {
      const tokenizer = brain === 'gemma'
        ? (await AutoProcessor.from_pretrained(repo, local)).tokenizer
        : await AutoTokenizer.from_pretrained(repo, local);
      if (!tokenizer) throw new Error('This brain has no tokenizer.');
      const settings: Parameters<typeof AutoModelForCausalLM.from_pretrained>[1] = { ...options, ...local, progress_callback: info => {
        if (info.status === 'progress_total') send({ type: 'progress', brain, progress: info.progress });
      } };
      const model = await (brain === 'gemma' ? Gemma4ForConditionalGeneration : AutoModelForCausalLM).from_pretrained(repo, settings);
      try { StructuredOutputProcessor.warmup(tokenizer); }
      catch (error) { await model.dispose(); throw error; }
      const player = { id: brain, tokenizer, model };
      loaded.set(brain, player);
      send({ type: 'ready', brain });
      return player;
    } finally { env.allowLocalModels = previous; }
  }

  function dispatch(data: Request) {
    if (closed) return;
    if (data.type === 'abort') {
      turns.get(data.id)?.abort();
      return;
    }
    const controller = data.type === 'next_step' ? new AbortController() : undefined;
    if (controller && data.type === 'next_step') turns.set(data.id, controller);
    queue = queue.then(async () => {
      const { brain } = data;
      try {
        if (closed || controller?.signal.aborted) return;
        if (data.type === 'check') return await checkCache(brain);
        if (data.type === 'dispose') return await dispose(brain);
        if (data.type === 'load') {
          const alreadyLoaded = loaded.has(brain);
          await load(brain, data.single, data.approved);
          if (alreadyLoaded) send({ type: 'ready', brain });
          return;
        }
        if (data.type !== 'next_step' || !controller) return;
        const { id } = data;
        const { signal } = controller;
        const check = () => signal.throwIfAborted();
        const stop = new InterruptableStoppingCriteria();
        signal.addEventListener('abort', () => stop.interrupt(), { once: true });
        if (!loaded.has(brain)) send({ type: 'turn_loading', id });
        const player = await load(brain, data.single);
        check();
        const start = performance.now();
        const move = await takeTurn(player, new Game(data.grid, data.side), {
          turn: data, stop, check,
          emit: event => { if (!signal.aborted) send(event); },
        });
        check();
        send({ type: 'move', id, move, ms: performance.now() - start });
      } catch (error) {
        const message = errorText(error);
        if (data.type === 'next_step') {
          if (!controller?.signal.aborted) send({ type: 'turn_error', id: data.id, message, gpu: isGPU(message) });
        } else send({ type: 'model_error', brain, message, gpu: isGPU(message) });
      } finally {
        if (data.type === 'next_step') turns.delete(data.id);
      }
    });
  }

  function close() {
    closed = true;
    for (const turn of turns.values()) turn.abort();
    queue = queue.then(async () => {
      await Promise.allSettled([...loaded.keys()].map(dispose));
    });
  }

  return { dispatch, close };
}
