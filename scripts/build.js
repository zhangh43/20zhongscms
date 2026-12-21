import { build } from 'esbuild'
import { cp, readFile, rm, writeFile } from 'node:fs/promises'
const crest = await readFile('20_logo.png')
await rm('dist', { force: true, recursive: true })
await cp('public', 'dist', { recursive: true })
await writeFile('dist/20_logo.png', crest)
// A white, transparent crest needs a backing even in the browser tab.
await writeFile(
  'dist/favicon.svg',
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">
    <circle cx="50" cy="50" r="50" fill="#174894"/>
    <image x="4" y="4" width="92" height="92" href="data:image/png;base64,${crest.toString('base64')}"/>
  </svg>`,
)
await build({
  entryPoints: ['src/main.jsx'],
  bundle: true,
  external: ['*.webp'],
  outdir: 'dist',
  jsx: 'automatic',
  target: ['safari15', 'chrome100'],
  minify: true,
})
