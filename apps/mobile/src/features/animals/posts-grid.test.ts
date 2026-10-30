import { type Post } from '@patudos/shared';
import { chunkRows, toGridItem, toGridItems } from './posts-grid';

const variant = { url: 'https://cdn.test/p.webp', width: 320, height: 320 };
const photo = (id: string) => ({
  id,
  thumb: { ...variant, url: `https://cdn.test/${id}.webp` },
  medium: variant,
  large: variant,
});

function post(id: string, photos: number): Post {
  return {
    id,
    type: 'REGULAR',
    caption: '',
    visibility: 'PUBLIC',
    author: {
      id: 'u1',
      displayName: 'Rita',
      avatar: null,
      createdAt: '2026-01-01T00:00:00.000Z',
      org: null,
    },
    animals: [],
    photos: Array.from({ length: photos }, (_, i) => photo(`${id}-p${i}`)),
    likesCount: 0,
    commentsCount: 0,
    likedByMe: false,
    createdAt: '2026-01-02T00:00:00.000Z',
  };
}

describe('toGridItem', () => {
  it('uses the first photo thumb and flags multi-photo posts', () => {
    expect(toGridItem(post('a', 3))).toEqual({
      id: 'a',
      uri: 'https://cdn.test/a-p0.webp',
      multiPhoto: true,
    });
    expect(toGridItem(post('b', 1)).multiPhoto).toBe(false);
  });

  it('tolerates a post without ready photos', () => {
    expect(toGridItem(post('c', 0))).toEqual({ id: 'c', uri: null, multiPhoto: false });
  });
});

describe('toGridItems', () => {
  it('flattens pages in order and drops repeated ids', () => {
    const items = toGridItems([
      { items: [post('a', 1), post('b', 2)], nextCursor: 'x' },
      { items: [post('b', 2), post('c', 1)], nextCursor: null },
    ]);
    expect(items.map((i) => i.id)).toEqual(['a', 'b', 'c']);
  });

  it('returns an empty list before the first page', () => {
    expect(toGridItems(undefined)).toEqual([]);
  });
});

describe('chunkRows', () => {
  it('splits into rows of three and pads the last row with null', () => {
    expect(chunkRows([1, 2, 3, 4, 5])).toEqual([
      [1, 2, 3],
      [4, 5, null],
    ]);
  });

  it('produces no rows for no items', () => {
    expect(chunkRows([])).toEqual([]);
  });

  it('honours a custom column count', () => {
    expect(chunkRows(['a', 'b', 'c'], 2)).toEqual([
      ['a', 'b'],
      ['c', null],
    ]);
  });
});
