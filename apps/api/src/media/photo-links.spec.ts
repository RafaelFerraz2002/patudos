import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { PHOTO_LINKS } from './photo-links.js';

const SCALAR_TYPES = new Set([
  'String',
  'Int',
  'DateTime',
  'Json',
  'PhotoStatus',
  'Boolean',
]);

/** Relation fields of `model Photo` in schema.prisma (fields whose type is another model). */
function photoRelations(): string[] {
  const schema = readFileSync(
    join(import.meta.dirname, '../../prisma/schema.prisma'),
    'utf8',
  );
  const block = /^model Photo \{([\s\S]*?)^\}/m.exec(schema)?.[1];
  if (!block) throw new Error('model Photo not found in schema.prisma');
  const names: string[] = [];
  for (const line of block.split('\n')) {
    const m = /^\s+(\w+)\s+([A-Z]\w*)(\[\]|\?)?/.exec(line);
    if (m && !SCALAR_TYPES.has(m[2]!)) names.push(m[1]!);
  }
  return names;
}

describe('PHOTO_LINKS', () => {
  it('lists every relation of the Photo model except owner and embedding', () => {
    const expected = photoRelations().filter(
      (n) => n !== 'owner' && n !== 'embedding',
    );
    expect(expected.length).toBeGreaterThan(0);
    expect(new Set(PHOTO_LINKS.map((l) => l.relation))).toEqual(
      new Set(expected),
    );
  });
});
