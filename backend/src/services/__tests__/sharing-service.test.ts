import { beforeEach, describe, expect, it, vi } from 'vitest'

const { db } = vi.hoisted(() => ({
  db: {
    document: { findFirst: vi.fn() },
    sharedLink: {
      findMany: vi.fn(),
      findFirst: vi.fn(),
      findUnique: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      deleteMany: vi.fn(),
      updateMany: vi.fn(),
    },
    sharedComment: { findMany: vi.fn(), findFirst: vi.fn(), create: vi.fn(), update: vi.fn(), delete: vi.fn() },
    sharedView: { upsert: vi.fn(), findMany: vi.fn() },
    user: { findUnique: vi.fn() },
  },
}))

vi.mock('../../lib/prisma.js', () => ({ prisma: db }))

import { SharingError, sharingService } from '../sharing-service.js'

const content = {
  type: 'doc',
  content: [
    { type: 'paragraph', content: [{ type: 'text', text: 'Ada llega al puerto.' }] },
    { type: 'paragraph', content: [{ type: 'text', text: 'El barco zarpa.' }] },
  ],
}

function linkRow(overrides: Record<string, unknown> = {}) {
  return {
    id: 'l1',
    token: 'tok-abc',
    includeChildren: true,
    allowComments: true,
    createdAt: new Date(),
    document: {
      id: 'd1',
      title: 'Capítulo 1',
      content,
      userId: 'owner-1',
      children: [{ id: 'd2', title: 'Escena', content, order: 0 }],
    },
    createdBy: { id: 'owner-1', name: 'Ivar' },
    ...overrides,
  }
}

describe('sharing-service', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  describe('links', () => {
    it('creates a link only for the owner and rotates previous links', async () => {
      db.document.findFirst.mockResolvedValue({ id: 'd1' })
      db.sharedLink.deleteMany.mockResolvedValue({ count: 1 })
      db.sharedLink.create.mockResolvedValue({ id: 'l2', token: 'tok-new' })
      const link = await sharingService.createLink('d1', 'owner-1', { includeChildren: true })
      expect(db.document.findFirst).toHaveBeenCalledWith({ where: { id: 'd1', userId: 'owner-1' }, select: { id: true } })
      expect(db.sharedLink.deleteMany).toHaveBeenCalledWith({ where: { documentId: 'd1', revokedAt: null } })
      expect(link).toEqual({ id: 'l2', token: 'tok-new' })
    })

    it('refuses link creation for non-owners', async () => {
      db.document.findFirst.mockResolvedValue(null)
      expect(await sharingService.createLink('d1', 'intruso', {})).toBeNull()
      expect(db.sharedLink.create).not.toHaveBeenCalled()
    })

    it('revokes active links for the owner only', async () => {
      db.document.findFirst.mockResolvedValue(null)
      expect(await sharingService.revokeLink('d1', 'intruso')).toBe(false)
      db.document.findFirst.mockResolvedValue({ id: 'd1' })
      db.sharedLink.updateMany.mockResolvedValue({ count: 1 })
      expect(await sharingService.revokeLink('d1', 'owner-1')).toBe(true)
      expect(db.sharedLink.updateMany).toHaveBeenCalledWith({
        where: { documentId: 'd1', revokedAt: null },
        data: { revokedAt: expect.any(Date) },
      })
    })

    it('updates the active link options without rotating the token', async () => {
      db.document.findFirst.mockResolvedValue({ id: 'd1' })
      db.sharedLink.findFirst.mockResolvedValue({ id: 'l1' })
      db.sharedLink.update.mockResolvedValue({ id: 'l1', token: 'tok-abc', includeChildren: true, allowComments: false })
      const link = await sharingService.updateLink('d1', 'owner-1', { allowComments: false })
      expect(db.sharedLink.update).toHaveBeenCalledWith({ where: { id: 'l1' }, data: { allowComments: false } })
      expect(db.sharedLink.deleteMany).not.toHaveBeenCalled()
      expect(link).toMatchObject({ token: 'tok-abc', allowComments: false })
    })

    it('refuses option updates without ownership or an active link', async () => {
      db.document.findFirst.mockResolvedValue(null)
      expect(await sharingService.updateLink('d1', 'intruso', { allowComments: false })).toBeNull()
      db.document.findFirst.mockResolvedValue({ id: 'd1' })
      db.sharedLink.findFirst.mockResolvedValue(null)
      await expect(sharingService.updateLink('d1', 'owner-1', { allowComments: false })).rejects.toMatchObject({
        code: 'LINK_NOT_FOUND',
      })
      expect(db.sharedLink.update).not.toHaveBeenCalled()
    })

    it('fails to read revoked or unknown tokens', async () => {
      db.sharedLink.findFirst.mockResolvedValue(null)
      await expect(sharingService.readShared('nope')).rejects.toThrow(SharingError)
    })
  })

  describe('readShared', () => {
    it('exposes only title, blocks, owner display name and comments', async () => {
      db.sharedLink.findFirst.mockResolvedValue(linkRow())
      db.sharedComment.findMany.mockResolvedValue([])
      const payload = await sharingService.readShared('tok-abc')
      expect(payload.title).toBe('Capítulo 1')
      expect(payload.blocks).toEqual([
        { type: 'paragraph', text: 'Ada llega al puerto.' },
        { type: 'paragraph', text: 'El barco zarpa.' },
      ])
      expect(payload.ownerName).toBe('Ivar')
      expect(payload.children).toEqual([
        {
          id: 'd2',
          title: 'Escena',
          blocks: [
            { type: 'paragraph', text: 'Ada llega al puerto.' },
            { type: 'paragraph', text: 'El barco zarpa.' },
          ],
        },
      ])
      expect(Object.keys(payload).sort()).toEqual(
        ['allowComments', 'blocks', 'children', 'comments', 'includeChildren', 'ownerName', 'title', 'token'].sort(),
      )
    })

    it('orders the child pages like the editor tree', async () => {
      db.sharedLink.findFirst.mockResolvedValue(linkRow())
      db.sharedComment.findMany.mockResolvedValue([])
      await sharingService.readShared('tok-abc')
      expect(db.sharedLink.findFirst).toHaveBeenCalledWith(expect.objectContaining({
        include: expect.objectContaining({
          document: expect.objectContaining({
            select: expect.objectContaining({
              children: expect.objectContaining({ orderBy: [{ order: 'asc' }, { createdAt: 'asc' }] }),
            }),
          }),
        }),
      }))
    })

    it('omits children when includeChildren is off', async () => {
      db.sharedLink.findFirst.mockResolvedValue(linkRow({ includeChildren: false }))
      db.sharedComment.findMany.mockResolvedValue([])
      const payload = await sharingService.readShared('tok-abc')
      expect(payload.children).toEqual([])
    })
  })

  describe('comments', () => {
    it('creates comments anchored to a paragraph with anonymous default', async () => {
      db.sharedLink.findFirst.mockResolvedValue(linkRow())
      db.sharedComment.create.mockResolvedValue({
        id: 'c1',
        blockIndex: 1,
        quote: 'El barco zarpa.',
        body: 'Mejorar el ritmo',
        authorName: 'Anónimo',
        resolvedAt: null,
        createdAt: new Date('2026-10-10T10:00:00Z'),
      })
      const comment = await sharingService.addComment(
        'tok-abc',
        { blockIndex: 1, quote: 'El barco zarpa.', body: '  Mejorar el ritmo  ' },
        null,
      )
      expect(db.sharedComment.create).toHaveBeenCalledWith({
        data: {
          sharedLinkId: 'l1',
          pageId: null,
          blockIndex: 1,
          quote: 'El barco zarpa.',
          body: 'Mejorar el ritmo',
          authorName: 'Anónimo',
          userId: null,
        },
      })
      expect(comment.authorName).toBe('Anónimo')
      expect(comment.orphan).toBe(false)
    })

    it('rejects empty comments and comments when disabled', async () => {
      db.sharedLink.findFirst.mockResolvedValue(linkRow())
      await expect(sharingService.addComment('tok-abc', { blockIndex: 0, body: '   ' }, null)).rejects.toThrow(SharingError)
      db.sharedLink.findFirst.mockResolvedValue(linkRow({ allowComments: false }))
      await expect(sharingService.addComment('tok-abc', { blockIndex: 0, body: 'hola' }, null)).rejects.toMatchObject({
        code: 'COMMENTS_DISABLED',
      })
    })

    it('marks who can manage and delete each comment', async () => {
      db.sharedLink.findFirst.mockResolvedValue({ id: 'l1', document: { content, userId: 'owner-1' } })
      db.sharedComment.findMany.mockResolvedValue([
        {
          id: 'c1',
          blockIndex: 0,
          quote: '',
          body: 'ritmo',
          authorName: 'Lectora',
          userId: 'reader-1',
          resolvedAt: null,
          createdAt: new Date('2026-10-10T10:00:00Z'),
        },
      ])
      const [asReader] = await sharingService.listComments('tok-abc', 'reader-1')
      expect(asReader).toMatchObject({ canManage: false, canDelete: true })
      const [asOwner] = await sharingService.listComments('tok-abc', 'owner-1')
      expect(asOwner).toMatchObject({ canManage: true, canDelete: true })
      const [asAnonymous] = await sharingService.listComments('tok-abc')
      expect(asAnonymous).toMatchObject({ canManage: false, canDelete: false })
    })

    it('re-anchors comments when the paragraph moved', async () => {
      db.sharedLink.findFirst.mockResolvedValue(linkRow())
      db.sharedComment.create.mockResolvedValue({
        id: 'c1',
        blockIndex: 0,
        quote: 'El barco zarpa.',
        body: 'ok',
        authorName: 'Anónimo',
        resolvedAt: null,
        createdAt: new Date(),
      })
      const comment = await sharingService.addComment('tok-abc', { blockIndex: 0, quote: 'El barco zarpa.', body: 'ok' }, null)
      expect(comment.effectiveBlockIndex).toBe(1)
    })

    it('anchors comments on a shared child page and stores its id', async () => {
      db.sharedLink.findFirst.mockResolvedValue(linkRow())
      db.sharedComment.create.mockResolvedValue({
        id: 'c2',
        pageId: 'd2',
        blockIndex: 1,
        quote: 'El barco zarpa.',
        body: 'ok',
        authorName: 'Anónimo',
        resolvedAt: null,
        createdAt: new Date(),
      })
      const comment = await sharingService.addComment(
        'tok-abc',
        { pageId: 'd2', blockIndex: 0, quote: 'El barco zarpa.', body: 'ok' },
        null,
      )
      expect(db.sharedComment.create).toHaveBeenCalledWith({
        data: expect.objectContaining({ pageId: 'd2', blockIndex: 1 }),
      })
      expect(comment.pageId).toBe('d2')
      expect(comment.effectiveBlockIndex).toBe(1)
    })

    it('rejects comments on pages that are not part of the shared link', async () => {
      db.sharedLink.findFirst.mockResolvedValue(linkRow())
      await expect(
        sharingService.addComment('tok-abc', { pageId: 'ajena', blockIndex: 0, body: 'hola' }, null),
      ).rejects.toMatchObject({ code: 'PAGE_NOT_FOUND' })
      db.sharedLink.findFirst.mockResolvedValue(linkRow({ includeChildren: false }))
      await expect(
        sharingService.addComment('tok-abc', { pageId: 'd2', blockIndex: 0, body: 'hola' }, null),
      ).rejects.toMatchObject({ code: 'PAGE_NOT_FOUND' })
      expect(db.sharedComment.create).not.toHaveBeenCalled()
    })

    it('uses the account name when a logged-in reader comments without a name', async () => {
      db.sharedLink.findFirst.mockResolvedValue(linkRow())
      db.user.findUnique.mockResolvedValue({ name: 'Lectora' })
      db.sharedComment.create.mockResolvedValue({
        id: 'c3',
        pageId: null,
        blockIndex: 0,
        quote: '',
        body: 'hola',
        authorName: 'Lectora',
        resolvedAt: null,
        createdAt: new Date(),
      })
      const comment = await sharingService.addComment('tok-abc', { blockIndex: 0, body: 'hola' }, 'reader-1')
      expect(db.user.findUnique).toHaveBeenCalledWith({ where: { id: 'reader-1' }, select: { name: true } })
      expect(db.sharedComment.create).toHaveBeenCalledWith({ data: expect.objectContaining({ authorName: 'Lectora' }) })
      expect(comment.authorName).toBe('Lectora')
    })

    it('lets a logged-in reader comment anonymously with an empty name', async () => {
      db.sharedLink.findFirst.mockResolvedValue(linkRow())
      db.sharedComment.create.mockResolvedValue({
        id: 'c4',
        pageId: null,
        blockIndex: 0,
        quote: '',
        body: 'sin nombre',
        authorName: 'Anónimo',
        resolvedAt: null,
        createdAt: new Date(),
      })
      const comment = await sharingService.addComment('tok-abc', { blockIndex: 0, body: 'sin nombre', authorName: '' }, 'reader-1')
      expect(db.user.findUnique).not.toHaveBeenCalled()
      expect(db.sharedComment.create).toHaveBeenCalledWith({ data: expect.objectContaining({ authorName: 'Anónimo' }) })
      expect(comment.authorName).toBe('Anónimo')
    })

    it('respects an explicit pseudonym when there is a session', async () => {
      db.sharedLink.findFirst.mockResolvedValue(linkRow())
      db.sharedComment.create.mockResolvedValue({
        id: 'c5',
        pageId: null,
        blockIndex: 0,
        quote: '',
        body: 'ok',
        authorName: 'Pluma',
        resolvedAt: null,
        createdAt: new Date(),
      })
      const comment = await sharingService.addComment('tok-abc', { blockIndex: 0, body: 'ok', authorName: 'Pluma' }, 'reader-1')
      expect(db.user.findUnique).not.toHaveBeenCalled()
      expect(db.sharedComment.create).toHaveBeenCalledWith({ data: expect.objectContaining({ authorName: 'Pluma' }) })
      expect(comment.authorName).toBe('Pluma')
    })

    it('resolves each comment against the page it belongs to', async () => {
      db.sharedLink.findFirst.mockResolvedValue({
        id: 'l1',
        includeChildren: true,
        document: {
          content,
          userId: 'owner-1',
          children: [
            {
              id: 'd2',
              content: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Otra escena.' }] }] },
            },
          ],
        },
      })
      db.sharedComment.findMany.mockResolvedValue([
        {
          id: 'c1', pageId: null, blockIndex: 1, quote: 'El barco zarpa.', body: 'r',
          authorName: 'A', userId: null, resolvedAt: null, createdAt: new Date(),
        },
        {
          id: 'c2', pageId: 'd2', blockIndex: 0, quote: 'Otra escena.', body: 's',
          authorName: 'A', userId: null, resolvedAt: null, createdAt: new Date(),
        },
      ])
      const rows = await sharingService.listComments('tok-abc')
      expect(rows[0]).toMatchObject({ pageId: null, effectiveBlockIndex: 1, orphan: false })
      expect(rows[1]).toMatchObject({ pageId: 'd2', effectiveBlockIndex: 0, orphan: false })
    })

    it('lets only the owner resolve comments', async () => {
      db.sharedLink.findFirst.mockResolvedValue({
        id: 'l1',
        document: { userId: 'owner-1' },
      })
      db.sharedComment.update.mockResolvedValue({ id: 'c1' })
      expect(await sharingService.resolveComment('tok-abc', 'c1', 'intruso', true)).toBeNull()
      expect(await sharingService.resolveComment('tok-abc', 'c1', 'owner-1', true)).toEqual({ id: 'c1' })
    })

    it('lets the author or the owner delete comments', async () => {
      db.sharedLink.findFirst.mockResolvedValue({ id: 'l1', document: { userId: 'owner-1' } })
      db.sharedComment.findFirst.mockResolvedValue({ id: 'c1', userId: 'author-1' })
      expect(await sharingService.deleteComment('tok-abc', 'c1', 'intruso')).toBe(false)
      expect(db.sharedComment.delete).not.toHaveBeenCalled()
      expect(await sharingService.deleteComment('tok-abc', 'c1', 'author-1')).toBe(true)
      expect(await sharingService.deleteComment('tok-abc', 'c1', 'owner-1')).toBe(true)
    })
  })

  describe('inbox', () => {
    const childContent = {
      type: 'doc',
      content: [
        { type: 'paragraph', content: [{ type: 'text', text: 'Otra escena.' }] },
        { type: 'paragraph', content: [{ type: 'text', text: 'Segunda escena.' }] },
      ],
    }

    function inboxLink() {
      return {
        id: 'l1',
        token: 'tok-abc',
        document: {
          id: 'd1',
          title: 'Historia',
          projectId: 'p1',
          content,
          children: [{ id: 'd2', title: 'Capítulo 1', content: childContent }],
        },
      }
    }

    it('lists the comments of the owner links with page and paragraph context', async () => {
      db.sharedLink.findMany.mockResolvedValue([inboxLink()])
      db.sharedComment.findMany.mockResolvedValue([
        {
          id: 'c2', sharedLinkId: 'l1', pageId: 'd2', blockIndex: 1, quote: '', body: 'ritmo',
          authorName: 'Lectora', userId: 'reader-1', resolvedAt: null,
          createdAt: new Date('2026-11-25T10:00:00Z'),
        },
        {
          id: 'c1', sharedLinkId: 'l1', pageId: null, blockIndex: 0, quote: 'Ada llega al puerto.', body: 'portada',
          authorName: 'Anónimo', userId: null, resolvedAt: new Date('2026-11-24T10:00:00Z'),
          createdAt: new Date('2026-11-24T10:00:00Z'),
        },
      ])
      const items = await sharingService.listInbox('owner-1')
      expect(db.sharedLink.findMany).toHaveBeenCalledWith(expect.objectContaining({
        where: { revokedAt: null, document: { userId: 'owner-1' } },
      }))
      expect(items[0]).toMatchObject({
        id: 'c2', token: 'tok-abc', projectId: 'p1', documentTitle: 'Historia',
        pageId: 'd2', pageTitle: 'Capítulo 1', effectiveBlockIndex: 1, quote: 'Segunda escena.',
        body: 'ritmo', authorName: 'Lectora', resolved: false,
      })
      expect(items[1]).toMatchObject({
        id: 'c1', pageId: null, pageTitle: 'Historia', effectiveBlockIndex: 0,
        quote: 'Ada llega al puerto.', resolved: true,
      })
    })

    it('returns nothing when the owner has no active links', async () => {
      db.sharedLink.findMany.mockResolvedValue([])
      expect(await sharingService.listInbox('owner-1')).toEqual([])
      expect(db.sharedComment.findMany).not.toHaveBeenCalled()
    })

    it('marks comments of a missing page as orphans', async () => {
      db.sharedLink.findMany.mockResolvedValue([inboxLink()])
      db.sharedComment.findMany.mockResolvedValue([
        {
          id: 'c3', sharedLinkId: 'l1', pageId: 'borrada', blockIndex: 0, quote: 'x', body: 'y',
          authorName: 'A', userId: null, resolvedAt: null, createdAt: new Date(),
        },
      ])
      const [item] = await sharingService.listInbox('owner-1')
      expect(item).toMatchObject({
        pageId: 'borrada', pageTitle: 'Historia', effectiveBlockIndex: null, orphan: true,
      })
    })
  })

  describe('views', () => {
    it('records views for logged-in visitors', async () => {
      db.sharedLink.findFirst.mockResolvedValue({ id: 'l1' })
      db.sharedView.upsert.mockResolvedValue({})
      await sharingService.recordView('tok-abc', 'u1')
      expect(db.sharedView.upsert).toHaveBeenCalledWith({
        where: { sharedLinkId_userId: { sharedLinkId: 'l1', userId: 'u1' } },
        update: { lastViewedAt: expect.any(Date) },
        create: { sharedLinkId: 'l1', userId: 'u1' },
      })
    })

    it('lists shared documents for the current user', async () => {
      db.sharedView.findMany.mockResolvedValue([
        {
          lastViewedAt: new Date('2026-10-10T10:00:00Z'),
          sharedLink: {
            token: 'tok-abc',
            allowComments: true,
            document: { id: 'd1', title: 'Capítulo 1' },
            createdBy: { id: 'owner-1', name: 'Ivar' },
          },
        },
      ])
      const list = await sharingService.listSharedWithMe('u1')
      expect(list).toEqual([
        {
          token: 'tok-abc',
          documentId: 'd1',
          title: 'Capítulo 1',
          ownerName: 'Ivar',
          lastViewedAt: '2026-10-10T10:00:00.000Z',
          allowComments: true,
        },
      ])
    })
  })
})
