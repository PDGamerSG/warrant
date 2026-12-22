// The page in preview/ shows the sample without Jira. It is built from the app's own code and kept
// in the repository, so it must be built again whenever that code changes.

import { existsSync, readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
// @ts-expect-error A plain script without types.
import { previewPage } from '../scripts/build-preview.mjs';

const built = readFileSync(new URL('../preview/index.html', import.meta.url), 'utf8');

it('is up to date: npm run build:preview', async () => {
  expect((await previewPage()) === built).toBe(true);
});

it('asks for nothing from outside, and links to parts of the page that exist', () => {
  const [page, script] = built.split('<script>');
  expect(page).not.toMatch(/@import|<link|<iframe/);
  // Pictures and the typeface lie beside the page, in the same repository.
  const files = [...page!.matchAll(/\b(?:src|srcset)="?([^"\s>]+)|url\(([^)]+)\)/g)].map((m) => m[1] ?? m[2]!).filter((file) => !file.startsWith('#'));
  expect(files.length).toBeGreaterThan(0);
  for (const file of files) {
    expect(file).toMatch(/^assets\/[\w-]+\.(?:webp|woff2)$/);
    expect(existsSync(new URL(`../preview/${file}`, import.meta.url))).toBe(true);
  }
  const ids = new Set([...built.matchAll(/\bid="([^"]+)"/g)].map((m) => m[1]));
  for (const [, id] of built.matchAll(/(?:href="|url\()#([^")]+)/g)) expect(ids).toContain(id);
  expect(script).not.toMatch(/\b(?:fetch\(|XMLHttpRequest|WebSocket|sendBeacon|import\()/);
});

// A dot's larger press area needs a dot that is positioned. The dots of the legend are not, and
// without this rule one of them covered the whole window: no button could be pressed.
it('gives the dots of the legend no press area', () => {
  expect(built).toMatch(/\.dot:after\{content:"";position:absolute/);
  expect(built).toContain('.real .key .dot:after{content:none}');
});
