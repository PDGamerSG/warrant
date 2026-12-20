import { describe, expect, it } from 'vitest';
import { adfText } from '../../src/jira/adf-text';

const p = (...text: string[]) => ({ type: 'paragraph', content: text.map((t) => ({ type: 'text', text: t })) });

describe('text of a Jira description', () => {
  it('keeps one line per paragraph, list item and table row', () => {
    const doc = {
      type: 'doc',
      version: 1,
      content: [
        { type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: 'Change' }] },
        p('Brake threshold ', 'to 1.1 s'),
        { type: 'bulletList', content: [{ type: 'listItem', content: [p('first')] }, { type: 'listItem', content: [p('second')] }] },
        {
          type: 'table',
          content: [
            { type: 'tableRow', content: [{ type: 'tableCell', content: [p('Warning lead time')] }, { type: 'tableCell', content: [p('2.0')] }, { type: 'tableCell', content: [p('2.2')] }] },
          ],
        },
        { type: 'paragraph', content: [{ type: 'text', text: 'one' }, { type: 'hardBreak' }, { type: 'text', text: 'two' }] },
      ],
    };
    expect(adfText(doc)).toBe('Change\nBrake threshold to 1.1 s\nfirst\nsecond\nWarning lead time | 2.0 | 2.2\none\ntwo');
  });

  it.each([null, undefined, 'text', {}, { type: 'doc' }, { type: 'doc', content: [null, 5] }])('reads nothing from %j', (doc) => {
    expect(adfText(doc)).toBe('');
  });
});
