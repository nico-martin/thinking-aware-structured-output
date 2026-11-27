---
title: Cloud Four
emoji: ☁️
colorFrom: yellow
colorTo: blue
short_description: Connect Four with Gemma 4 and LFM3, running in your browser
tags:
  - transformers.js
  - webgpu
  - structured-output
  - connect-four
sdk: static
app_build_command: pnpm build
app_file: dist/index.html
---

# Cloud Four

Play Connect Four against Gemma 4 or LFM3, watch two models play, or choose **Me** on both sides for local two-player play. Transformers.js runs in your browser with WebGPU. Open **Moves** to see thinking traces, tool calls, and token stats.

[Play on Hugging Face](https://huggingface.co/spaces/nico-martin/cloud-four) · [Source on GitHub](https://github.com/nico-martin/thinking-aware-structured-output)

## Run it

Use Node.js 22 and pnpm 11:

```sh
pnpm install --frozen-lockfile
pnpm dev
```

- **Test:** `pnpm test` and `pnpm test:parser`
- **Build:** `pnpm build` writes the static site to `dist/`
- **Deploy:** `pnpm deploy` publishes to Hugging Face. Requires Git LFS, Git Xet, and SSH write access to the Space.
