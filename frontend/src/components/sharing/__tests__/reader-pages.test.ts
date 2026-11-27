import { describe, expect, it } from 'vitest'
import { readerPages } from '../reader-pages'
import type { SharedDocument } from '@/services/sharing'

function makeDoc(overrides: Partial<SharedDocument> = {}): SharedDocument {
  return {
    token: 'tok',
    title: 'Historia',
    blocks: [{ type: 'paragraph', text: 'Portada.' }],
    ownerName: 'Ivar',
    includeChildren: true,
    allowComments: true,
    children: [
      { id: 'c1', title: 'Capítulo 1', blocks: [{ type: 'paragraph', text: 'Uno.' }] },
      { id: 'c2', title: 'Capítulo 2', blocks: [{ type: 'paragraph', text: 'Dos.' }] },
    ],
    comments: [],
    ...overrides,
  }
}

describe('readerPages', () => {
  it('puts the root first when it has text and keeps the child order', () => {
    const pages = readerPages(makeDoc(), 'Inicio')
    expect(pages.map((page) => [page.key, page.pageId, page.title])).toEqual([
      ['root', null, 'Inicio'],
      ['c1', 'c1', 'Capítulo 1'],
      ['c2', 'c2', 'Capítulo 2'],
    ])
  })

  it('skips an empty root and starts with the first child', () => {
    const pages = readerPages(makeDoc({ blocks: [] }), 'Inicio')
    expect(pages.map((page) => page.key)).toEqual(['c1', 'c2'])
  })

  it('returns no pages when the root is empty and children are not included', () => {
    expect(readerPages(makeDoc({ blocks: [], children: [] }), 'Inicio')).toEqual([])
  })

  it('keeps the blocks of every page', () => {
    const pages = readerPages(makeDoc(), 'Inicio')
    expect(pages[2].blocks[0]).toEqual({ type: 'paragraph', text: 'Dos.' })
  })
})
