---
title: Cloud Four
emoji: ☁️
colorFrom: green
colorTo: blue
sdk: static
app_build_command: pnpm build
app_file: dist/index.html
---

# Cloud Four

A browser-based Connect Four toy powered by Transformers.js `4.4.0-next.1`. Play LFM3 or Gemma 4, hand a seat to a different brain mid-game, or let two clouds play. Each move starts from the current board, not a chat history.

## Run it

Use Node.js 22 and pnpm 11:

```sh
pnpm install --frozen-lockfile
pnpm dev
pnpm test
pnpm test:parser
pnpm build
pnpm preview
```

Cloud brains require a WebGPU adapter and enough memory to load the selected ONNX weights. When you select a brain, the app checks `ModelRegistry.is_cached` for the selected device, quantization and tokenizer/processor files. If weights are missing, the cloud shows a **Download** button with an estimated size when available, then shows progress in the same place. Cache discovery may fetch configuration metadata. Cached models can warm up without another download. Browser storage policies can evict cached files.

`dist/` is the static site. The Space metadata above makes Hugging Face build it with pnpm. There is no inference backend. If you do not have WebGPU, choose **Me** on both clouds for local two-player play.

Run `pnpm deploy` to build locally and publish `dist/` to the [Cloud Four Space](https://huggingface.co/spaces/nico-martin/cloud-four). The script requires Git LFS, Git Xet, and an SSH key with write access to the Space.

## What the demo shows

- **Response parsing:** Transformers.js runs on the browser’s main thread. The parser separates `reasoning_content`, `tool_calls` and `content`. The cloud’s speech card shows its live reasoning and validated move.
- **One conversation per turn:** The model starts with the current board and can call `hover` to preview a column. The game appends the assistant message and tool results to the same conversation until the model returns a move. After three tool rounds it requires a JSON answer; an incomplete or invalid move triggers a constrained retry without thinking. The game validates the move before dropping a disc, and flags any legal fallback.
- **Full-screen table:** Choose **Me**, **Gemma 4** or **LFM3** on each cloud. **Start game** is available when both seats are ready. **New game** clears the board and keeps the current matchup.
- **Moves overview:** Review the current game in play order. Expand a model move to see its thinking, tool results, returned content, and raw output for each generation, including retries.
- **Brain swaps:** Seat colors and the current board stay put. Swapping the active brain interrupts generation at a stopping-criteria boundary and rejects late events from the abandoned turn.
- **Rendering:** Lightweight Three.js meshes and hand-tuned disc animation. Simple view and reduced motion keep the same game rules.

## Spec §12 verification

| Question | Result |
| --- | --- |
| Do both response templates work? | `pnpm test:parser` checked both real Hub tokenizers with canned responses containing thinking, `hover` with an integer, and `taunt` with a string. Both passed one-shot and streamed parsing. |
| Can constrained output emit tools? | On both templates, the JSON constraint masks the native tool opener while allowing legal JSON and EOS. The game allows native tool calls first and uses the JSON constraint when requiring a final answer. |
| Thinking, tools and tool results together? | Both chat templates rendered the thinking-enabled tool prompt and a follow-up with `assistant.tool_calls` and `tool` messages containing JSON text. Tool messages carry `name` and `tool_call_id` for template compatibility. |
| Are special tokens preserved? | The parser test fed actual tokenizer IDs through `TextStreamer` with `skip_special_tokens: false`; both streamed messages retained the necessary delimiters. |
| Is the thinking protocol accepted? | The logits test accepted reasoning before constrained content for both models, with no fallback warning. The Gemma tool-call opener pattern did not prevent construction. The shipped generation configs both include the tokenizer EOS. |
| Do both models plus WebGL fit? | Both brains ran together with the 3D scene in Chrome on an Apple M3 Max, with a verified Gemma 4 → LFM3 → Gemma 4 handoff. Memory use was not profiled. Use Simple view, one brain at a time, or the same brain on both sides if needed. |
| Play quality? | Not measured. The benchmark below is available to run the matchups on a WebGPU machine. No win rates, blunder rates or speed results are claimed. |

### Run the play-quality benchmark

On the Vite dev server, download both brains through the app, reload the page so only the benchmark uses inference, then run this in the browser dev console:

```js
const { benchmark } = await import('/src/benchmark.ts');
await benchmark({ count: 10 });
```

It runs ten games per matchup, including both self-play matchups, with thinking enabled and first brain alternated in the mixed matchup. It logs wins, draws, win rates, failed immediate wins or blocks when a block is possible, fallback count and mean seconds per turn. Loading and animation are excluded from turn timing. If both brains cannot stay resident, call `benchmark({ count: 10, single: true })`. The harness will not download uncached weights without `allowDownload: true`.
