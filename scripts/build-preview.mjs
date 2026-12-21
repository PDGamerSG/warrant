// Builds preview/index.html, one file without outside requests: the page, its style and the app's
// own rule and reader. Run it after a change to either: npm run build:preview

import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const at = (path) => fileURLToPath(new URL(`../${path}`, import.meta.url));

export async function previewPage() {
  const { outputFiles } = await build({ entryPoints: [at('preview/main.ts')], bundle: true, minify: true, write: false, format: 'iife', target: 'es2022', charset: 'utf8', legalComments: 'none' });
  const page = await readFile(at('preview/page.html'), 'utf8');
  return page.replace('/*APP*/', () => outputFiles[0].text.replaceAll('</script', '<\\/script').trim());
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  await writeFile(at('preview/index.html'), await previewPage());
  console.log('preview/index.html');
}
