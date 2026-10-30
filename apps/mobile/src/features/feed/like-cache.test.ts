import { type Post } from '@patudos/shared';
import { type PostPage } from '@/api/posts';
import {
  applyCommentDeltaToPages,
  applyLike,
  applyLikeToPages,
  findPostInPages,
  removeAuthorFromPages,
  removePostFromPages,
  updatePostInPages,
} from './like-cache';

const variant = { url: 'https://cdn.test/p.webp', width: 320, height: 240 };
const author = {
  id: 'a1a1a1a1-0000-4000-8000-000000000001',
  displayName: 'Rita',
  avatar: null,
  createdAt: '2026-01-01T00:00:00.000Z',
  org: null,
};

function post(id: string, overrides: Partial<Post> = {}): Post {
  return {
    id,
    type: 'REGULAR',
    caption: '',
    visibility: 'PUBLIC',
    author,
    animals: [],
    photos: [{ id: `${id}-photo`, thumb: variant, medium: variant, large: variant }],
    likesCount: 2,
    commentsCount: 0,
    likedByMe: false,
    createdAt: '2026-09-01T00:00:00.000Z',
    ...overrides,
  };
}

const pages: PostPage[] = [
  { items: [post('p1'), post('p2')], nextCursor: 'c1' },
  { items: [post('p3'), post('p4', { likedByMe: true, likesCount: 1 })], nextCursor: null },
];

describe('applyLike', () => {
  it('likes and unlikes idempotently', () => {
    const liked = applyLike(post('x'), true);
    expect(liked).toMatchObject({ likedByMe: true, likesCount: 3 });
    expect(applyLike(liked, true)).toBe(liked);
    expect(applyLike(liked, false)).toMatchObject({ likedByMe: false, likesCount: 2 });
  });

  it('never lets the count go negative', () => {
    expect(applyLike(post('x', { likedByMe: true, likesCount: 0 }), false).likesCount).toBe(0);
  });
});

describe('applyLikeToPages', () => {
  it('patches the post wherever it is and keeps the other pages by identity', () => {
    const next = applyLikeToPages(pages, 'p3', true);
    expect(next).not.toBe(pages);
    expect(next[0]).toBe(pages[0]);
    expect(next[1]).not.toBe(pages[1]);
    expect(next[1]?.items[0]).toMatchObject({ id: 'p3', likedByMe: true, likesCount: 3 });
    expect(next[1]?.items[1]).toBe(pages[1]?.items[1]);
    expect(next[1]?.nextCursor).toBeNull();
  });

  it('returns the same array when nothing changes', () => {
    expect(applyLikeToPages(pages, 'missing', true)).toBe(pages);
    // p4 is already liked → no-op.
    expect(applyLikeToPages(pages, 'p4', true)).toBe(pages);
  });

  it('unlikes across pages without going negative', () => {
    const zero: PostPage[] = [
      { items: [post('z', { likedByMe: true, likesCount: 0 })], nextCursor: null },
    ];
    expect(applyLikeToPages(zero, 'z', false)[0]?.items[0]?.likesCount).toBe(0);
  });
});

describe('other page patches', () => {
  it('updatePostInPages applies an arbitrary update', () => {
    const next = updatePostInPages(pages, 'p1', (p) => ({ ...p, caption: 'olá' }));
    expect(next[0]?.items[0]?.caption).toBe('olá');
    expect(next[0]?.items[1]).toBe(pages[0]?.items[1]);
  });

  it('applyCommentDeltaToPages clamps at zero', () => {
    expect(applyCommentDeltaToPages(pages, 'p2', 1)[0]?.items[1]?.commentsCount).toBe(1);
    expect(applyCommentDeltaToPages(pages, 'p2', -5)[0]?.items[1]?.commentsCount).toBe(0);
  });

  it('removePostFromPages drops only that post', () => {
    const next = removePostFromPages(pages, 'p2');
    expect(next[0]?.items.map((p) => p.id)).toEqual(['p1']);
    expect(next[1]).toBe(pages[1]);
    expect(removePostFromPages(pages, 'nope')).toBe(pages);
  });

  it('removeAuthorFromPages drops every post by the blocked user', () => {
    const other = { ...author, id: 'b2b2b2b2-0000-4000-8000-000000000002' };
    const mixed: PostPage[] = [
      { items: [post('p1'), post('p2', { author: other })], nextCursor: null },
    ];
    expect(removeAuthorFromPages(mixed, author.id)[0]?.items.map((p) => p.id)).toEqual(['p2']);
  });

  it('findPostInPages searches every page', () => {
    expect(findPostInPages(pages, 'p4')?.id).toBe('p4');
    expect(findPostInPages(pages, 'zzz')).toBeUndefined();
    expect(findPostInPages(undefined, 'p1')).toBeUndefined();
  });
});
