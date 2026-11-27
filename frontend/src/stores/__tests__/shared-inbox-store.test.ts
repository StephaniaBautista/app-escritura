import { beforeEach, describe, expect, it, vi } from 'vitest'
import { useSharedInboxStore } from '../shared-inbox-store'
import type { SharedInboxItem } from '@/services/sharing'

const { inbox, resolveComment } = vi.hoisted(() => ({
  inbox: vi.fn(),
  resolveComment: vi.fn(),
}))

vi.mock('@/services/sharing', () => ({
  sharingApi: { inbox, resolveComment },
}))

function item(overrides: Partial<SharedInboxItem> = {}): SharedInboxItem {
  return {
    id: 'c1', token: 'tok', documentId: 'd1', documentTitle: 'Historia', projectId: 'p1',
    pageId: null, pageTitle: 'Historia', blockIndex: 0, effectiveBlockIndex: 0,
    quote: '', body: '', authorName: 'Lectora', resolved: false, orphan: false,
    createdAt: '2026-11-25T12:00:00.000Z',
    ...overrides,
  }
}

describe('shared-inbox-store', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    useSharedInboxStore.setState({ comments: [], loading: false, error: null, loadedAt: null })
  })

  it('loads the inbox and records the refresh time', async () => {
    inbox.mockResolvedValue([item()])
    await useSharedInboxStore.getState().load()
    expect(useSharedInboxStore.getState().comments).toHaveLength(1)
    expect(useSharedInboxStore.getState().loadedAt).toBeTruthy()
    expect(useSharedInboxStore.getState().error).toBeNull()
  })

  it('keeps the error when the inbox cannot load', async () => {
    inbox.mockRejectedValue(new Error('sin sesión'))
    await useSharedInboxStore.getState().load()
    expect(useSharedInboxStore.getState().error).toBe('sin sesión')
    expect(useSharedInboxStore.getState().loading).toBe(false)
  })

  it('marks a comment resolved with the requested value', async () => {
    resolveComment.mockResolvedValue({ id: 'c1', resolvedAt: new Date().toISOString() })
    useSharedInboxStore.setState({ comments: [item()] })
    await useSharedInboxStore.getState().setResolved('tok', 'c1', true)
    expect(resolveComment).toHaveBeenCalledWith('tok', 'c1', true)
    expect(useSharedInboxStore.getState().comments[0].resolved).toBe(true)
  })
})
