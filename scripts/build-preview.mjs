// Builds preview/index.html: the page, its parts, their style and the app's own rule and reader in
// one file. Only the pictures and the typeface in preview/assets/ are separate. Run it after a
// change to any of them: npm run build:preview

import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { build, transform } from 'esbuild';

const at = (path) => fileURLToPath(new URL(`../${path}`, import.meta.url));
const read = (path) => readFile(at(path), 'utf8');

/** The parts in the order of the page. Each has a style of its own. */
const PARTS = ['film', 'tour', 'flow', 'how', 'proof'];

/** The film on YouTube. While this is empty, the page has no film section and no link to it. */
const FILM = process.env.WARRANT_FILM ?? '';

export async function previewPage() {
  const { outputFiles } = await build({
    stdin: { contents: "import './main'; import './parts/tour.js';", resolveDir: at('preview') },
    bundle: true, minify: true, write: false, format: 'iife', target: 'es2022', charset: 'utf8', legalComments: 'none',
  });
  const styles = await Promise.all(['base', 'page', ...PARTS.filter((name) => name !== 'film')].map((name) => read(`preview/parts/${name}.css`)));
  const { code: css } = await transform(styles.join('\n'), { loader: 'css', minify: true, charset: 'utf8', legalComments: 'none' });
  let page = await read('preview/page.html');
  for (const name of PARTS) {
    const part = await read(`preview/parts/${name}.html`);
    page = page.replace(`<!--PART:${name}-->`, () => (name === 'film' && !FILM ? '' : part.trim()));
  }
  page = page.replace(/<!--IF-FILM(.*?)-->/g, (_, html) => (FILM ? html : '')).replaceAll('{{FILM}}', FILM);
  return page.replace('/*CSS*/', () => css.trim()).replace('/*APP*/', () => outputFiles[0].text.replaceAll('</script', '<\\/script').trim());
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  await writeFile(at('preview/index.html'), await previewPage());
  console.log('preview/index.html');
}
