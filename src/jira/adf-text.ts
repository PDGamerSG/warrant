// The words of an Atlassian Document Format document: one line per paragraph, list item
// and table row. Marks, links, mentions and media are left out.

interface Node {
  type?: unknown;
  text?: unknown;
  content?: unknown;
}

const childrenOf = (node: Node): Node[] => (Array.isArray(node.content) ? node.content.filter((c): c is Node => typeof c === 'object' && c !== null) : []);

const INLINE_BLOCKS = new Set(['paragraph', 'heading', 'codeBlock', 'taskItem', 'decisionItem', 'caption']);

function linesOf(node: Node): string[] {
  if (INLINE_BLOCKS.has(String(node.type))) {
    return childrenOf(node)
      .map((c) => (c.type === 'hardBreak' ? '\n' : typeof c.text === 'string' ? c.text : ''))
      .join('')
      .split('\n');
  }
  if (node.type === 'tableRow') return [childrenOf(node).map((cell) => childrenOf(cell).flatMap(linesOf).join(' ')).join(' | ')];
  return childrenOf(node).flatMap(linesOf);
}

export function adfText(doc: unknown): string {
  if (typeof doc !== 'object' || doc === null) return '';
  return linesOf(doc as Node)
    .map((line) => line.trim())
    .filter(Boolean)
    .join('\n');
}
