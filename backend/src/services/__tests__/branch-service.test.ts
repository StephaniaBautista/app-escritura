import { beforeEach, describe, expect, it, vi } from 'vitest'

const { db } = vi.hoisted(() => ({
  db: {
    branch: { findFirst: vi.fn(), findMany: vi.fn(), create: vi.fn(), update: vi.fn(), delete: vi.fn() },
    document: { findFirst: vi.fn() },
    documentVersion: { findFirst: vi.fn(), findMany: vi.fn() },
  },
}))

vi.mock('../../lib/prisma.js', () => ({ prisma: db }))

import { branchService } from '../branch-service.js'

const branch = (overrides: Record<string, unknown> = {}) => ({
  id: 'b1',
  name: 'main',
  documentId: 'd1',
  sourceVersionId: null,
  userId: 'u1',
  createdAt: new Date('2026-10-10T10:00:00Z'),
  ...overrides,
})

describe('branch-service', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  describe('ensureMainBranch', () => {
    it('returns the existing main branch', async () => {
      db.branch.findFirst.mockResolvedValue(branch())
      const result = await branchService.ensureMainBranch('d1', 'u1')
      expect(db.branch.create).not.toHaveBeenCalled()
      expect(result.name).toBe('main')
    })

    it('creates main when the document has no branch yet', async () => {
      db.branch.findFirst.mockResolvedValue(null)
      db.branch.create.mockResolvedValue(branch())
      const result = await branchService.ensureMainBranch('d1', 'u1')
      expect(db.branch.create).toHaveBeenCalledWith({ data: { documentId: 'd1', name: 'main', userId: 'u1' } })
      expect(result.id).toBe('b1')
    })
  })

  it('lists the branches of the owner and marks main', async () => {
    db.branch.findMany.mockResolvedValue([branch({ id: 'b1', name: 'main' }), branch({ id: 'b2', name: 'final' })])
    const rows = await branchService.list('d1', 'u1')
    expect(db.branch.findMany).toHaveBeenCalledWith({
      where: { documentId: 'd1', userId: 'u1' },
      orderBy: [{ name: 'asc' }],
    })
    expect(rows).toMatchObject([{ id: 'b1', isMain: true }, { id: 'b2', isMain: false }])
  })

  describe('create', () => {
    it('fails when the document does not belong to the user', async () => {
      db.document.findFirst.mockResolvedValue(null)
      expect(await branchService.create('d1', 'u1', 'final')).toBeNull()
      expect(db.branch.create).not.toHaveBeenCalled()
    })

    it('fails on duplicated branch names', async () => {
      db.document.findFirst.mockResolvedValue({ id: 'd1' })
      db.branch.findFirst.mockResolvedValue(branch({ id: 'b2', name: 'final' }))
      expect(await branchService.create('d1', 'u1', 'final')).toBeNull()
      expect(db.branch.create).not.toHaveBeenCalled()
    })

    it('fails when the source version does not belong to the document', async () => {
      db.document.findFirst.mockResolvedValue({ id: 'd1' })
      db.branch.findFirst.mockResolvedValue(null)
      db.documentVersion.findFirst.mockResolvedValue(null)
      expect(await branchService.create('d1', 'u1', 'final', 'v-ajena')).toBeNull()
      expect(db.branch.create).not.toHaveBeenCalled()
    })

    it('creates a branch from a valid version', async () => {
      db.document.findFirst.mockResolvedValue({ id: 'd1' })
      db.branch.findFirst.mockResolvedValue(null)
      db.documentVersion.findFirst.mockResolvedValue({ id: 'v1' })
      db.branch.create.mockResolvedValue(branch({ id: 'b2', name: 'final', sourceVersionId: 'v1' }))
      const created = await branchService.create('d1', 'u1', 'final', 'v1')
      expect(db.branch.create).toHaveBeenCalledWith({
        data: { documentId: 'd1', name: 'final', sourceVersionId: 'v1', userId: 'u1' },
      })
      expect(created).toMatchObject({ id: 'b2', isMain: false })
    })
  })

  it('gets a branch only when it belongs to the user', async () => {
    db.branch.findFirst.mockResolvedValue(null)
    expect(await branchService.get('b1', 'u1')).toBeNull()
    db.branch.findFirst.mockResolvedValue(branch({ id: 'b2', name: 'final' }))
    expect(await branchService.get('b2', 'u1')).toMatchObject({ id: 'b2', isMain: false })
  })

  describe('rename', () => {
    it('never renames main', async () => {
      db.branch.findFirst.mockResolvedValue(branch())
      expect(await branchService.rename('b1', 'u1', 'otra')).toBeNull()
      expect(db.branch.update).not.toHaveBeenCalled()
    })

    it('rejects names already used in the same document', async () => {
      db.branch.findFirst
        .mockResolvedValueOnce(branch({ id: 'b2', name: 'final' }))
        .mockResolvedValueOnce(branch({ id: 'b3', name: 'final' }))
      expect(await branchService.rename('b2', 'u1', 'final')).toBeNull()
      expect(db.branch.update).not.toHaveBeenCalled()
    })

    it('renames a branch when the name is free', async () => {
      db.branch.findFirst
        .mockResolvedValueOnce(branch({ id: 'b2', name: 'final' }))
        .mockResolvedValueOnce(null)
      db.branch.update.mockResolvedValue(branch({ id: 'b2', name: 'final-2' }))
      const updated = await branchService.rename('b2', 'u1', 'final-2')
      expect(db.branch.update).toHaveBeenCalledWith({ where: { id: 'b2' }, data: { name: 'final-2' } })
      expect(updated).toMatchObject({ name: 'final-2', isMain: false })
    })
  })

  describe('delete', () => {
    it('never deletes main or branches of other users', async () => {
      db.branch.findFirst.mockResolvedValue(branch())
      expect(await branchService.delete('b1', 'u1')).toBe(false)
      db.branch.findFirst.mockResolvedValue(null)
      expect(await branchService.delete('b2', 'u1')).toBe(false)
      expect(db.branch.delete).not.toHaveBeenCalled()
    })

    it('deletes a non-main branch', async () => {
      db.branch.findFirst.mockResolvedValue(branch({ id: 'b2', name: 'final' }))
      db.branch.delete.mockResolvedValue({ id: 'b2' })
      expect(await branchService.delete('b2', 'u1')).toBe(true)
      expect(db.branch.delete).toHaveBeenCalledWith({ where: { id: 'b2' } })
    })
  })

  it('builds the graph with branch colors, names and parent edges', async () => {
    db.document.findFirst.mockResolvedValue({ id: 'd1' })
    db.branch.findMany.mockResolvedValue([
      branch({ id: 'b1', name: 'main' }),
      branch({ id: 'b2', name: 'final' }),
    ])
    db.documentVersion.findMany.mockResolvedValue([
      { id: 'v1', version: 1, branchId: 'b1', title: 'Inicio', createdAt: new Date('2026-10-10T10:00:00Z'), parents: [] },
      { id: 'v2', version: 2, branchId: 'b2', title: 'Final', createdAt: new Date('2026-10-10T11:00:00Z'), parents: [{ parentId: 'v1' }] },
    ])
    const graph = await branchService.getGraph('d1', 'u1')
    if (!graph) throw new Error('graph expected')
    expect(graph.nodes).toMatchObject([
      { id: 'v1', branchName: 'main', parentIds: [] },
      { id: 'v2', branchName: 'final', parentIds: ['v1'] },
    ])
    expect(graph.edges).toEqual([{ from: 'v1', to: 'v2' }])
    expect(graph.branches).toEqual([
      { id: 'b1', name: 'main', color: '#3b82f6' },
      { id: 'b2', name: 'final', color: '#ef4444' },
    ])
  })

  it('returns null when the document belongs to another user', async () => {
    db.document.findFirst.mockResolvedValue(null)
    await expect(branchService.getGraph('d1', 'u2')).resolves.toBeNull()
    expect(db.branch.findMany).not.toHaveBeenCalled()
  })
})
