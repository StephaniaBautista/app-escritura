import { randomBytes } from 'node:crypto'
import { prisma } from '../lib/prisma.js'
import { blocksOutline, quoteHead, resolveAnchor, type BlockOutline } from '../lib/comment-anchor.js'

export const COMMENT_MAX_LEN = 2000
export const AUTHOR_MAX_LEN = 40
export const QUOTE_MAX_LEN = 200

export class SharingError extends Error {
  constructor(message: string, readonly code: string, readonly statusCode: number) {
    super(message)
  }
}

function newToken(): string {
  return randomBytes(32).toString('base64url')
}

function shareTtlMs(): number {
  const days = Number.parseInt(process.env.SHARE_LINK_TTL_DAYS ?? '90', 10)
  return (Number.isFinite(days) && days > 0 ? days : 90) * 24 * 60 * 60 * 1000
}

function isExpired(link: { createdAt: Date }): boolean {
  return Date.now() - link.createdAt.getTime() > shareTtlMs()
}

function sanitizeBody(value: string): string {
  return value.trim().slice(0, COMMENT_MAX_LEN)
}

function sanitizeAuthor(value: string | undefined): string {
  const name = (value ?? '').trim().slice(0, AUTHOR_MAX_LEN)
  return name || 'Anónimo'
}

export interface SharedCommentPayload {
  id: string
  pageId: string | null
  blockIndex: number
  quote: string
  body: string
  authorName: string
  resolved: boolean
  createdAt: string
  orphan: boolean
  effectiveBlockIndex: number | null
  canManage: boolean
  canDelete: boolean
}

export interface SharedInboxItem {
  id: string
  token: string
  documentId: string
  documentTitle: string
  projectId: string
  pageId: string | null
  pageTitle: string
  blockIndex: number
  effectiveBlockIndex: number | null
  quote: string
  body: string
  authorName: string
  resolved: boolean
  orphan: boolean
  createdAt: string
}

export interface SharedDocumentPayload {
  token: string
  title: string
  blocks: BlockOutline[]
  ownerName: string
  includeChildren: boolean
  allowComments: boolean
  children: { id: string; title: string; blocks: BlockOutline[] }[]
  comments: SharedCommentPayload[]
}

function pageContentOf(
  document: { content: unknown; children?: { id: string; content: unknown }[] },
  includeChildren: boolean,
  pageId: string | null,
): unknown | undefined {
  if (pageId === null) return document.content
  if (!includeChildren) return undefined
  return document.children?.find((child) => child.id === pageId)?.content
}

async function activeLink(token: string) {
  const link = await prisma.sharedLink.findFirst({
    where: { token, revokedAt: null },
    include: {
      document: {
        select: {
          id: true,
          title: true,
          content: true,
          userId: true,
          children: {
            select: { id: true, title: true, content: true, order: true },
            orderBy: [{ order: 'asc' }, { createdAt: 'asc' }],
          },
        },
      },
      createdBy: { select: { id: true, name: true } },
    },
  })
  if (!link || isExpired(link)) return null
  return link
}

async function ownedLink(documentId: string, userId: string) {
  const document = await prisma.document.findFirst({
    where: { id: documentId, userId },
    select: { id: true },
  })
  return document ? true : false
}

export const sharingService = {
  async createLink(documentId: string, userId: string, options: { includeChildren?: boolean; allowComments?: boolean }) {
    if (!(await ownedLink(documentId, userId))) return null
    await prisma.sharedLink.deleteMany({ where: { documentId, revokedAt: null } })
    return prisma.sharedLink.create({
      data: {
        token: newToken(),
        documentId,
        createdById: userId,
        includeChildren: options.includeChildren === true,
        allowComments: options.allowComments !== false,
      },
    })
  },

  async getLink(documentId: string, userId: string) {
    if (!(await ownedLink(documentId, userId))) return null
    const link = await prisma.sharedLink.findFirst({
      where: { documentId, revokedAt: null },
      orderBy: { createdAt: 'desc' },
    })
    return link && !isExpired(link) ? link : null
  },

  async updateLink(
    documentId: string,
    userId: string,
    options: { includeChildren?: boolean; allowComments?: boolean },
  ) {
    if (!(await ownedLink(documentId, userId))) return null
    const data: { includeChildren?: boolean; allowComments?: boolean } = {}
    if (typeof options.includeChildren === 'boolean') data.includeChildren = options.includeChildren
    if (typeof options.allowComments === 'boolean') data.allowComments = options.allowComments
    const link = await prisma.sharedLink.findFirst({
      where: { documentId, revokedAt: null },
      orderBy: { createdAt: 'desc' },
      select: { id: true, createdAt: true },
    })
    if (!link || isExpired(link)) {
      throw new SharingError('No hay link activo', 'LINK_NOT_FOUND', 404)
    }
    if (Object.keys(data).length === 0) {
      return prisma.sharedLink.findUnique({ where: { id: link.id } })
    }
    return prisma.sharedLink.update({ where: { id: link.id }, data })
  },

  async revokeLink(documentId: string, userId: string) {
    if (!(await ownedLink(documentId, userId))) return false
    await prisma.sharedLink.updateMany({
      where: { documentId, revokedAt: null },
      data: { revokedAt: new Date() },
    })
    return true
  },

  async listComments(token: string, viewerId: string | null = null): Promise<SharedCommentPayload[]> {
    const link = await prisma.sharedLink.findFirst({
      where: { token, revokedAt: null },
      select: {
        id: true,
        includeChildren: true,
        createdAt: true,
        document: {
          select: {
            content: true,
            userId: true,
            children: { select: { id: true, content: true } },
          },
        },
      },
    })
    if (!link || isExpired(link)) {
      throw new SharingError('Enlace no encontrado', 'SHARED_NOT_FOUND', 404)
    }
    const isOwner = viewerId !== null && link.document.userId === viewerId
    const comments = await prisma.sharedComment.findMany({
      where: {
        sharedLinkId: link.id,
        ...(link.includeChildren ? {} : { pageId: null }),
      },
      orderBy: { createdAt: 'asc' },
    })
    return comments.map((comment) => {
      const anchor = resolveAnchor(
        pageContentOf(link.document, link.includeChildren, comment.pageId),
        comment.blockIndex,
        comment.quote,
      )
      return {
        id: comment.id,
        pageId: comment.pageId,
        blockIndex: comment.blockIndex,
        quote: comment.quote,
        body: comment.body,
        authorName: comment.authorName,
        resolved: comment.resolvedAt !== null,
        createdAt: comment.createdAt.toISOString(),
        orphan: anchor.orphan,
        effectiveBlockIndex: anchor.blockIndex,
        canManage: isOwner,
        canDelete: isOwner || (viewerId !== null && comment.userId === viewerId),
      }
    })
  },

  async readShared(token: string, viewerId: string | null = null): Promise<SharedDocumentPayload> {
    const link = await activeLink(token)
    if (!link) {
      throw new SharingError('Enlace no encontrado', 'SHARED_NOT_FOUND', 404)
    }
    return {
      token,
      title: link.document.title,
      blocks: blocksOutline(link.document.content),
      ownerName: link.createdBy.name ?? 'Anónimo',
      includeChildren: link.includeChildren,
      allowComments: link.allowComments,
      children: link.includeChildren
        ? link.document.children.map((child) => ({ id: child.id, title: child.title, blocks: blocksOutline(child.content) }))
        : [],
      comments: await sharingService.listComments(token, viewerId),
    }
  },

  async addComment(
    token: string,
    input: { pageId?: string | null; blockIndex: number; quote?: string; body: string; authorName?: string },
    userId: string | null,
  ): Promise<SharedCommentPayload> {
    const link = await activeLink(token)
    if (!link) {
      throw new SharingError('Enlace no encontrado', 'SHARED_NOT_FOUND', 404)
    }
    if (!link.allowComments) {
      throw new SharingError('Comentarios desactivados', 'COMMENTS_DISABLED', 403)
    }
    const body = sanitizeBody(input.body ?? '')
    if (!body) {
      throw new SharingError('Comentario vacío', 'COMMENT_EMPTY', 400)
    }
    const pageId = input.pageId === link.document.id ? null : (input.pageId ?? null)
    const content = pageContentOf(link.document, link.includeChildren, pageId)
    if (content === undefined) {
      throw new SharingError('Página no encontrada', 'PAGE_NOT_FOUND', 400)
    }
    const quote = quoteHead(input.quote ?? '', QUOTE_MAX_LEN)
    const anchor = resolveAnchor(content, input.blockIndex, quote)
    const accountName = userId
      ? (await prisma.user.findUnique({ where: { id: userId }, select: { name: true } }))?.name
      : undefined
    const created = await prisma.sharedComment.create({
      data: {
        sharedLinkId: link.id,
        pageId,
        blockIndex: anchor.blockIndex ?? input.blockIndex,
        quote,
        body,
        authorName: sanitizeAuthor(userId ? accountName ?? undefined : input.authorName),
        userId,
      },
    })
    return {
      id: created.id,
      pageId: created.pageId,
      blockIndex: created.blockIndex,
      quote: created.quote,
      body: created.body,
      authorName: created.authorName,
      resolved: false,
      createdAt: created.createdAt.toISOString(),
      orphan: anchor.orphan,
      effectiveBlockIndex: anchor.blockIndex,
      canManage: userId !== null && link.document.userId === userId,
      canDelete: userId !== null,
    }
  },

  async resolveComment(token: string, commentId: string, userId: string, resolved: boolean) {
    const link = await prisma.sharedLink.findFirst({
      where: { token, revokedAt: null },
      select: { id: true, document: { select: { userId: true } } },
    })
    if (!link || link.document.userId !== userId) return null
    const updated = await prisma.sharedComment.updateMany({
      where: { id: commentId, sharedLinkId: link.id },
      data: { resolvedAt: resolved ? new Date() : null },
    })
    if (updated.count === 0) return null
    return { id: commentId, resolved }
  },

  async deleteComment(token: string, commentId: string, userId: string) {
    const link = await prisma.sharedLink.findFirst({
      where: { token, revokedAt: null },
      select: { id: true, document: { select: { userId: true } } },
    })
    if (!link) return false
    const comment = await prisma.sharedComment.findFirst({
      where: { id: commentId, sharedLinkId: link.id },
      select: { id: true, userId: true },
    })
    if (!comment) return false
    const isOwner = link.document.userId === userId
    const isAuthor = comment.userId !== null && comment.userId === userId
    if (!isOwner && !isAuthor) return false
    await prisma.sharedComment.delete({ where: { id: commentId } })
    return true
  },

  async listInbox(userId: string): Promise<SharedInboxItem[]> {
    const links = await prisma.sharedLink.findMany({
      where: {
        revokedAt: null,
        createdAt: { gte: new Date(Date.now() - shareTtlMs()) },
        document: { userId },
      },
      select: {
        id: true,
        token: true,
        document: {
          select: {
            id: true,
            title: true,
            projectId: true,
            content: true,
            children: { select: { id: true, title: true, content: true } },
          },
        },
      },
    })
    if (links.length === 0) return []
    const comments = await prisma.sharedComment.findMany({
      where: { sharedLinkId: { in: links.map((link) => link.id) } },
      orderBy: { createdAt: 'desc' },
      take: 200,
    })
    const byLink = new Map(links.map((link) => [link.id, link]))
    const items: SharedInboxItem[] = []
    for (const comment of comments) {
      const link = byLink.get(comment.sharedLinkId)
      if (!link) continue
      const page = comment.pageId === null
        ? null
        : link.document.children.find((child) => child.id === comment.pageId) ?? null
      const content = comment.pageId === null ? link.document.content : page?.content
      const anchor = resolveAnchor(content, comment.blockIndex, comment.quote)
      const paragraph = anchor.blockIndex === null ? '' : blocksOutline(content)[anchor.blockIndex]?.text ?? ''
      items.push({
        id: comment.id,
        token: link.token,
        documentId: link.document.id,
        documentTitle: link.document.title,
        projectId: link.document.projectId,
        pageId: comment.pageId,
        pageTitle: page?.title ?? link.document.title,
        blockIndex: comment.blockIndex,
        effectiveBlockIndex: anchor.blockIndex,
        quote: quoteHead(paragraph || comment.quote, QUOTE_MAX_LEN),
        body: comment.body,
        authorName: comment.authorName,
        resolved: comment.resolvedAt !== null,
        orphan: anchor.orphan,
        createdAt: comment.createdAt.toISOString(),
      })
    }
    return items
  },

  async recordView(token: string, userId: string) {
    const link = await prisma.sharedLink.findFirst({
      where: { token, revokedAt: null },
      select: { id: true, createdAt: true },
    })
    if (!link || isExpired(link)) {
      throw new SharingError('Enlace no encontrado', 'SHARED_NOT_FOUND', 404)
    }
    await prisma.sharedView.upsert({
      where: { sharedLinkId_userId: { sharedLinkId: link.id, userId } },
      update: { lastViewedAt: new Date() },
      create: { sharedLinkId: link.id, userId },
    })
    return true
  },

  async listSharedWithMe(userId: string) {
    const views = await prisma.sharedView.findMany({
      where: {
        userId,
        sharedLink: {
          revokedAt: null,
          createdAt: { gte: new Date(Date.now() - shareTtlMs()) },
        },
      },
      orderBy: { lastViewedAt: 'desc' },
      include: {
        sharedLink: {
          select: {
            token: true,
            allowComments: true,
            document: { select: { id: true, title: true } },
            createdBy: { select: { id: true, name: true } },
          },
        },
      },
    })
    return views.map((view) => ({
      token: view.sharedLink.token,
      documentId: view.sharedLink.document.id,
      title: view.sharedLink.document.title,
      ownerName: view.sharedLink.createdBy.name ?? 'Anónimo',
      lastViewedAt: view.lastViewedAt.toISOString(),
      allowComments: view.sharedLink.allowComments,
    }))
  },
}
