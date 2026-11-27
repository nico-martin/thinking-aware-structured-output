import { useEffect, useRef, useState } from 'react';
import { BRAINS, seatName } from './brains';
import type { Brain, ModelStatus, Mood, Seat } from './brains';
import { Game } from './game';
import type { Side } from './game';
import type { createInference } from './inference';
import type { AttemptTrace, PlayedMove } from './moveTrace';
import type { Move, Reply, Request } from './protocol';

interface TurnOwner { id: number; side: Side; brain: Brain }
interface Placement extends TurnOwner { move: Move; attempts: AttemptTrace[] }
interface Thought extends TurnOwner { index: number; text: string }
const initialSeats: Record<Side, Seat> = { X: 'human', O: 'lfm' };
const seatsKey = 'cloud-four.seats';

function isSeat(value: unknown): value is Seat {
  return value === 'human' || (typeof value === 'string' && Object.hasOwn(BRAINS, value));
}

function readSeats(): Record<Side, Seat> {
  try {
    const saved: Partial<Record<Side, unknown>> | null = JSON.parse(localStorage.getItem(seatsKey) ?? 'null');
    return {
      X: isSeat(saved?.X) ? saved.X : initialSeats.X,
      O: isSeat(saved?.O) ? saved.O : initialSeats.O,
    };
  } catch {
    return initialSeats;
  }
}

export default function useCloudFour() {
  const [game, setGame] = useState(() => new Game());
  const [seats, setSeats] = useState(readSeats);
  const [started, setStarted] = useState(false);
  const [paused, setPaused] = useState(false);
  const [busy, setBusy] = useState(false);
  const [warming, setWarming] = useState(false);
  const [retrying, setRetrying] = useState(false);
  const [placement, setPlacement] = useState<Placement>();
  const [thinking, setThinking] = useState({ X: true, O: true });
  const speed = 1;
  const [sound, setSound] = useState(false);
  const [simple, setSimple] = useState(false);
  const [single, setSingle] = useState(false);
  const [models, setModels] = useState<Partial<Record<Brain, ModelStatus>>>({});
  const [gusts, setGusts] = useState<Partial<Record<Side, number>>>({});
  const [error, setError] = useState('');
  const [gpuError, setGPUError] = useState(false);
  const [moves, setMoves] = useState<PlayedMove[]>([]);
  const [score, setScore] = useState({ X: 0, O: 0 });
  const [moods, setMoods] = useState<Partial<Record<Side, Mood>>>({});
  const [thought, setThought] = useState<Thought>();
  const [swirl, setSwirl] = useState(false);
  const [legal, setLegal] = useState(false);
  const [announcements, setAnnouncements] = useState<{ id: number; text: string }[]>([]);
  const [lastDrop, setLastDrop] = useState<{ side: Side; row: number; column: number; key: number }>();
  const inference = useRef<Promise<ReturnType<typeof createInference>> | null>(null);
  const active = useRef<TurnOwner | null>(null);
  const serial = useRef(0);
  const logID = useRef(0);
  const attempts = useRef<AttemptTrace[]>([]);
  const downloading = useRef<Brain | undefined>(undefined);
  const handler = useRef<(data: Reply) => void>(() => {});
  const audio = useRef<AudioContext | undefined>(undefined);
  const reducedQuery = '(prefers-reduced-motion: reduce)';
  const [reduced, setReduced] = useState(() => matchMedia(reducedQuery).matches);
  const winner = game.winner();
  const lastMove = moves.at(-1);
  const finished = Boolean(winner || game.isDraw());
  const seat = seats[game.side];
  const canUseModels = Boolean(navigator.gpu);
  const modelsReady = [seats.X, seats.O].every(brain => brain === 'human' || (canUseModels && models[brain]?.state === 'ready'));
  const canDrop = started && !finished && !paused && modelsReady && seat === 'human';

  useEffect(() => {
    try {
      localStorage.setItem(seatsKey, JSON.stringify(seats));
    } catch { /* The game still works when browser storage is unavailable. */ }
  }, [seats]);

  useEffect(() => {
    const media = matchMedia(reducedQuery);
    const update = () => setReduced(media.matches);
    media.addEventListener('change', update);
    return () => media.removeEventListener('change', update);
  }, []);
  useEffect(() => () => {
    closeInference();
    void audio.current?.close();
  }, []);

  function closeInference() {
    const session = inference.current;
    inference.current = null;
    void session?.then(runtime => runtime.close(), () => {});
  }
  function post(data: Request) {
    const session = inference.current ??= import('./inference').then(({ createInference }) =>
      createInference(reply => { if (inference.current === session) handler.current(reply); }));
    void session.then(runtime => {
      if (inference.current === session) runtime.dispatch(data);
    }, () => {
      if (inference.current === session) {
        active.current = null;
        setBusy(false); setPaused(true); setPlacement(undefined); resetTurn();
        downloading.current = undefined;
        setModels(old => {
          const next = { ...old };
          for (const brain of Object.keys(BRAINS) as Brain[]) {
            if (old[brain]?.state === 'checking' || old[brain]?.state === 'loading') next[brain] = { state: 'missing' };
          }
          return next;
        });
        notifyError('The inference engine could not start. Try the download again or resume the game.');
        inference.current = null;
      }
    });
  }
  function playSound(kind: 'drop' | 'win') {
    if (!sound || !audio.current || audio.current.state !== 'running') return;
    const ctx = audio.current;
    const notes = kind === 'win' ? [523, 659, 784, 1047] : [280, 130];
    notes.forEach((frequency, i) => {
      const at = ctx.currentTime + i * (kind === 'win' ? .095 : .027);
      const tone = ctx.createOscillator(), gain = ctx.createGain();
      tone.type = kind === 'drop' ? 'triangle' : 'sine';
      tone.frequency.setValueAtTime(frequency, at);
      if (kind !== 'win') tone.frequency.exponentialRampToValueAtTime(frequency * .55, at + .07);
      gain.gain.setValueAtTime(.0001, at); gain.gain.exponentialRampToValueAtTime(.13, at + .014);
      gain.gain.exponentialRampToValueAtTime(.0001, at + .19);
      tone.connect(gain).connect(ctx.destination); tone.start(at); tone.stop(at + .2);
    });
  }
  function toggleSound() {
    if (!sound) { audio.current ??= new AudioContext(); void audio.current.resume(); }
    setSound(!sound);
  }
  function updateModel(brain: Brain, value: ModelStatus) {
    setModels(old => ({ ...old, [brain]: value }));
  }
  function restartInference() {
    closeInference();
    setModels(old => {
      const next = { ...old };
      for (const brain of Object.keys(BRAINS) as Brain[]) {
        if (old[brain]?.state === 'checking') delete next[brain];
      }
      return next;
    });
  }
  function resetTurn() {
    setSwirl(false); setLegal(false); setWarming(false); setRetrying(false);
    attempts.current = [];
  }
  function abort() {
    const abandoned = active.current?.id ?? placement?.id;
    if (active.current !== null) post({ type: 'abort', id: active.current.id });
    if (abandoned !== undefined) setThought(old => old?.id === abandoned ? undefined : old);
    active.current = null; setBusy(false); setPlacement(undefined); resetTurn();
  }
  function notifyError(message: string, gpu = false) { setError(message); setGPUError(gpu); }
  function announce(text: string) {
    const id = ++logID.current;
    setAnnouncements(old => [...old.slice(-19), { id, text }]);
  }
  function download(brain: Brain) {
    if (!canUseModels || downloading.current || models[brain]?.state !== 'missing') return;
    downloading.current = brain;
    notifyError('');
    updateModel(brain, { state: 'loading' });
    post({ type: 'load', brain, single, approved: true });
  }
  function applySeat(side: Side, next: Seat) {
    setSeats(old => ({ ...old, [side]: next }));
    setMoods(old => ({ ...old, [side]: undefined }));
    const gust = ++serial.current;
    setGusts(old => ({ ...old, [side]: gust }));
    setThought(old => old?.side === side ? undefined : old);
  }
  function pick(side: Side, next: Seat) {
    if (next === seats[side]) return;
    if (side === game.side) abort();
    notifyError('');
    applySeat(side, next);
  }
  function newGame() {
    abort(); setStarted(modelsReady); setPaused(false); notifyError(''); setThought(undefined);
    setGame(new Game()); setMoves([]); setMoods({}); setLastDrop(undefined);
  }
  function drop(entry: PlayedMove) {
    const { side, column, brain } = entry;
    if (side !== game.side) return;
    const next = game.clone();
    const cell = next.drop(column);
    if (!cell) return;
    setLastDrop({ side, row: cell[0], column, key: ++serial.current });
    setGame(next); setMoves(old => [...old, entry]);
    if (entry.brain !== 'human') setMoods(old => ({ ...old, [side]: entry.mood }));
    setSwirl(false); setLegal(false); setRetrying(false);
    const win = next.winner();
    if (win) setScore(old => ({ ...old, [side]: old[side] + 1 }));
    announce(`${seatName(brain)} dropped in column ${column}. ${win ? `${seatName(brain)} wins!` : next.isDraw() ? 'Draw!' : ''}`);
    playSound(win ? 'win' : 'drop');
  }
  handler.current = data => {
    if (data.type === 'ready') {
      if (downloading.current === data.brain) downloading.current = undefined;
      updateModel(data.brain, { state: 'ready' });
      return;
    }
    if (data.type === 'cache') {
      updateModel(data.brain, data.cached ? { state: 'ready' } : { state: 'missing', bytes: data.bytes });
      return;
    }
    if (data.type === 'progress') {
      if (downloading.current === data.brain) updateModel(data.brain, { state: 'loading', progress: data.progress });
      return;
    }
    if (data.type === 'model_error') {
      if (downloading.current === data.brain) {
        downloading.current = undefined;
        notifyError(data.message, data.gpu);
      }
      updateModel(data.brain, { state: 'missing' });
      return;
    }
    const owner = active.current;
    if (!('id' in data) || data.id !== owner?.id) return;
    if (data.type === 'turn_loading') { setWarming(true); return; }
    if (data.type === 'attempt') {
      attempts.current.push({ thinking: data.thinking, reasoning: '', content: '', raw: '', tools: [] });
      setWarming(false); setLegal(false); setSwirl(false);
      return;
    }
    const index = attempts.current.length - 1;
    const trace = attempts.current[index];
    if (data.type === 'raw') {
      if (trace) trace.raw += data.text;
    } else if (data.type === 'tool_result') {
      trace?.tools.push({ name: data.name, args: data.args, content: data.content });
    } else if (data.type === 'parsed') {
      const { reasoning_content, content } = data.message;
      if (trace) {
        trace.usage = data.usage;
        trace.parseError = data.error;
      }
      if (typeof reasoning_content === 'string' && reasoning_content) {
        if (trace) trace.reasoning = reasoning_content;
        announce(reasoning_content);
      }
      if (trace && content != null && content !== '') {
        trace.content = typeof content === 'string' ? content : JSON.stringify(content, null, 2);
      }
    } else if (data.type === 'event') {
      const e = data.event;
      if (e.field === 'reasoning_content') {
        if (e.type === 'region_open') setSwirl(true);
        if (e.type === 'region_chunk') {
          if (trace) trace.reasoning += e.text;
          setThought(old => ({ ...owner, index, text: (old?.id === owner.id && old.index === index ? old.text : '') + e.text }));
        }
        if (e.type === 'region_close') setSwirl(false);
      }
      if (e.field === 'content') {
        if (e.type === 'region_open') setLegal(true);
        if (trace && e.type === 'region_chunk') trace.content += e.text;
      }
    } else if (data.type === 'retry') {
      setRetrying(true); announce(`${seatName(owner.brain)} is choosing again without thinking.`);
    } else if (data.type === 'turn_error') {
      active.current = null; setBusy(false); resetTurn();
      notifyError(data.message, data.gpu);
      if (data.message.includes('needs download approval')) updateModel(owner.brain, { state: 'missing' });
      else setPaused(true);
      if (data.gpu && !downloading.current) restartInference();
    } else if (data.type === 'move') {
      active.current = null;
      if (owner.side !== game.side || !game.openColumns().includes(data.move.column)) {
        setBusy(false); setPaused(true); resetTurn();
        notifyError('The move no longer fits this board. Resume to retry the turn.');
        return;
      }
      setSwirl(false); setPlacement({ ...owner, move: data.move, attempts: attempts.current });
      attempts.current = [];
    }
  };

  useEffect(() => {
    if (!placement) return;
    const timer = setTimeout(() => {
      drop({ side: placement.side, brain: placement.brain, ...placement.move, attempts: placement.attempts });
      setPlacement(undefined); setBusy(false);
    }, reduced ? 0 : 750 / speed);
    return () => clearTimeout(timer);
  }, [placement, game, speed, reduced]);

  useEffect(() => {
    if (!canUseModels) return;
    for (const brain of new Set([seats.X, seats.O])) {
      if (brain === 'human' || models[brain]) continue;
      updateModel(brain, { state: 'checking' });
      post({ type: 'check', brain });
    }
  }, [seats, models, canUseModels]);

  useEffect(() => {
    if (!started || finished || seat === 'human' || paused || busy || !modelsReady) return;
    const timer = setTimeout(() => {
      resetTurn();
      const id = ++serial.current;
      active.current = { id, side: game.side, brain: seat }; setBusy(true);
      post({ type: 'next_step', brain: seat, id, side: game.side, grid: game.grid,
        lastMove: lastMove?.column, thinking: thinking[game.side], single });
    }, reduced ? 0 : 960 / speed);
    return () => clearTimeout(timer);
  }, [started, finished, seat, paused, busy, modelsReady, game, lastMove, thinking, speed, single, reduced]);

  function start() {
    if (!modelsReady) return;
    notifyError(''); setStarted(true); setPaused(false);
  }
  function pause() { if (!paused) abort(); else notifyError(''); setPaused(!paused); }
  return {
    game, seats, started, paused, busy, thinking, speed, sound, simple, single, models, modelsReady, canUseModels, canDrop,
    downloading: Object.values(models).some(model => model.state === 'loading'),
    warming, retrying, placement, gusts, error, gpuError, moves, lastMove, moods, thought, swirl, legal, announcements,
    lastDrop, reduced, winner, finished, seat, score,
    toggleThinking: (side: Side) => setThinking(old => ({ ...old, [side]: !old[side] })),
    setSimple, setSingle, toggleSound, start, pause, newGame, pick, download,
    humanDrop: (column: number) => { if (canDrop) drop({ side: game.side, brain: 'human', column }); },
  };
}
