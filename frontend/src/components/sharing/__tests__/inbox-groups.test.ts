import { describe, expect, it } from 'vitest'
import { commentEditorPath, commentsForDocument, unresolvedCount } from '../inbox-groups'
import type { SharedInboxItem } from '@/services/sharing'

function makeItem(overrides: Partial<SharedInboxItem> = {}): SharedInboxItem {
  return {
    id: 'c1',
    token: 'tok',
    documentId: 'd1',
    documentTitle: 'Historia',
    projectId: 'p1',
    pageId: 'page1',
    pageTitle: 'Capítulo 1',
    blockIndex: 0,
    effectiveBlockIndex: 0,
    quote: 'Ada llega.',
    body: 'Comentario',
    authorName: 'Lectora',
    resolved: false,
    orphan: false,
    createdAt: '2026-11-25T10:00:00.000Z',
    ...overrides,
  }
}

describe('commentsForDocument', () => {
  it('keeps comments of the open page and of the shared document itself', () => {
    const items = [
      makeItem({ id: 'page', pageId: 'page1' }),
      makeItem({ id: 'root', pageId: null, blockIndex: 2, effectiveBlockIndex: 2 }),
      makeItem({ id: 'other-page', pageId: 'page2' }),
      makeItem({ id: 'other-doc', pageId: null, documentId: 'd2' }),
    ]
    expect(commentsForDocument(items, 'page1').map((comment) => comment.id)).toEqual(['page'])
    expect(commentsForDocument(items, 'd1').map((comment) => comment.id)).toEqual(['root'])
  })

  it('counts only unresolved comments', () => {
    expect(unresolvedCount([makeItem(), makeItem({ id: 'c2', resolved: true })])).toBe(1)
  })

  it('opens the editor on the commented paragraph with a fresh nonce', () => {
    const first = commentEditorPath(makeItem({ effectiveBlockIndex: 3 }), '111')
    const second = commentEditorPath(makeItem({ effectiveBlockIndex: 3 }), '222')
    expect(first).toBe('/app/editor/p1/page1?commentBlock=3&commentId=c1&commentAt=111')
    expect(second).toBe('/app/editor/p1/page1?commentBlock=3&commentId=c1&commentAt=222')
    expect(first).not.toBe(second)
  })

  it('opens the editor without a paragraph when the comment is orphaned', () => {
    expect(commentEditorPath(makeItem({ orphan: true, effectiveBlockIndex: null }))).toBe('/app/editor/p1/page1')
  })

  it('opens the root document without a paragraph when the comment is on the root', () => {
    expect(commentEditorPath(makeItem({ pageId: null, effectiveBlockIndex: 2 }))).toBe('/app/editor/p1/d1')
  })
})
