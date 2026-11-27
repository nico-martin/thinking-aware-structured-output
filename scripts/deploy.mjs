import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const spaceRepository = 'git@hf.co:spaces/nico-martin/cloud-four';
const spaceUrl = 'https://huggingface.co/spaces/nico-martin/cloud-four';
const sourceUrl = 'https://github.com/nico-martin/thinking-aware-structured-output';
const projectDirectory = fileURLToPath(new URL('..', import.meta.url));
const distDirectory = join(projectDirectory, 'dist');

function run(command, args, options = {}) {
  const result = spawnSync(command, args, { cwd: projectDirectory, stdio: 'inherit', ...options });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(`${command} ${args.join(' ')} failed (${result.signal ?? result.status})`);
}

function updateSpaceReadme(directory) {
  const path = join(directory, 'README.md');
  const readme = existsSync(path) ? readFileSync(path, 'utf8') : '';
  const frontmatter = /^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/;
  const existing = frontmatter.exec(readme);
  let metadata = (existing?.[1] ?? 'pinned: false').replace(/^app_build_command:[^\r\n]*(?:\r?\n|$)/m, '');
  for (const [key, value] of Object.entries({
    title: 'Cloud Four',
    emoji: '☁️',
    colorFrom: 'yellow',
    colorTo: 'blue',
    short_description: 'Connect Four with Gemma 4 and LFM3, running in your browser',
    sdk: 'static',
    app_file: 'index.html',
  })) {
    const field = new RegExp(`^${key}:[^\\r\\n]*`, 'm');
    metadata = field.test(metadata) ? metadata.replace(field, `${key}: ${value}`) : `${metadata.trimEnd()}\n${key}: ${value}`;
  }
  if (!/^tags:/m.test(metadata)) {
    metadata = `${metadata.trimEnd()}\ntags:\n  - transformers.js\n  - webgpu\n  - structured-output\n  - connect-four`;
  }
  const body = readme.replace(frontmatter, '')
    .replace(/^Check out the configuration reference at https:\/\/huggingface\.co\/docs\/hub\/spaces-config-reference[^\r\n]*/m, '')
    .trim();
  const description = 'Cloud Four is a browser-based Connect Four game powered by Transformers.js. Play against Gemma 4 or LFM3, or choose **Me** on both clouds for local two-player play.';
  const source = body.includes(sourceUrl) ? '' : `\n\n[Source on GitHub](${sourceUrl})`;
  writeFileSync(path, `---\n${metadata.trim()}\n---\n\n${body || description}${source}\n`);
}

run('pnpm', ['run', 'build']);
if (!existsSync(join(distDirectory, 'index.html'))) {
  throw new Error('The production build did not produce dist/index.html.');
}

const temporaryDirectory = mkdtempSync(join(tmpdir(), 'cloud-four-deploy-'));
const spaceDirectory = join(temporaryDirectory, 'space');
const inSpace = { cwd: spaceDirectory };

try {
  run('git', ['clone', '--depth', '1', '--branch', 'main', spaceRepository, spaceDirectory], {
    env: { ...process.env, GIT_LFS_SKIP_SMUDGE: '1' },
  });
  run('git', ['xet', 'install', '--local'], inSpace);
  run('git', ['lfs', 'track', '*.wasm'], inSpace);

  // Replace deployment assets only inside the fresh Space clone.
  const preserved = new Set(['.git', '.gitattributes', 'README.md']);
  for (const entry of readdirSync(spaceDirectory)) {
    if (!preserved.has(entry)) rmSync(join(spaceDirectory, entry), { recursive: true, force: true });
  }
  for (const entry of readdirSync(distDirectory)) {
    if (!preserved.has(entry)) cpSync(join(distDirectory, entry), join(spaceDirectory, entry), { recursive: true });
  }
  updateSpaceReadme(spaceDirectory);

  run('git', ['add', '--all'], inSpace);
  const diff = spawnSync('git', ['diff', '--cached', '--quiet'], { ...inSpace, stdio: 'inherit' });
  if (diff.error) throw diff.error;
  if (diff.status === 0) {
    console.log('The Space is already up to date.');
  } else if (diff.status === 1) {
    run('git', ['commit', '-m', 'Deploy Cloud Four production build'], inSpace);
    run('git', ['push', 'origin', 'HEAD:main'], inSpace);
    console.log(`Deployed to ${spaceUrl}`);
  } else {
    throw new Error(`git diff failed (${diff.signal ?? diff.status})`);
  }
} finally {
  rmSync(temporaryDirectory, { recursive: true, force: true });
}
