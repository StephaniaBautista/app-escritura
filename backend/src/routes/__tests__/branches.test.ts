import { beforeEach, describe, expect, it, vi } from 'vitest'
import Fastify from 'fastify'

const { mocks } = vi.hoisted(() => ({
  mocks: {
    getSessionUser: vi.fn(),
    branchService: {
      list: vi.fn(),
      create: vi.fn(),
      getGraph: vi.fn(),
      get: vi.fn(),
      rename: vi.fn(),
      delete: vi.fn(),
    },
    mergeService: { merge: vi.fn() },
  },
}))

vi.mock('../../lib/session.js', () => ({ getSessionUser: mocks.getSessionUser }))
vi.mock('../../services/branch-service.js', () => ({ branchService: mocks.branchService }))
vi.mock('../../services/merge-service.js', () => ({ mergeService: mocks.mergeService }))

import { branchRoutes } from '../branches.js'

const user = { id: 'u1', email: 'a@b.c' }
const branch = { id: 'b1', name: 'main', documentId: 'd1', userId: 'u1', isMain: true }

async function buildApp() {
  const app = Fastify()
  await app.register(branchRoutes, { prefix: '/api' })
  await app.ready()
  return app
}

describe('branch routes', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.getSessionUser.mockResolvedValue(user)
  })

  it('rejects anonymous requests', async () => {
    mocks.getSessionUser.mockResolvedValue(null)
    const app = await buildApp()
    const response = await app.inject({ method: 'GET', url: '/api/documents/d1/branches' })
    expect(response.statusCode).toBe(401)
    await app.close()
  })

  it('lists the branches of a document', async () => {
    mocks.branchService.list.mockResolvedValue([branch])
    const app = await buildApp()
    const response = await app.inject({ method: 'GET', url: '/api/documents/d1/branches' })
    expect(response.statusCode).toBe(200)
    expect(response.json()).toEqual([branch])
    expect(mocks.branchService.list).toHaveBeenCalledWith('d1', 'u1')
    await app.close()
  })

  it('validates and creates a branch', async () => {
    const app = await buildApp()
    const missing = await app.inject({ method: 'POST', url: '/api/documents/d1/branches', payload: {} })
    expect(missing.statusCode).toBe(400)
    expect(missing.json().error.code).toBe('MISSING_FIELD')

    mocks.branchService.create.mockResolvedValue(null)
    const failed = await app.inject({ method: 'POST', url: '/api/documents/d1/branches', payload: { name: 'final' } })
    expect(failed.statusCode).toBe(400)
    expect(failed.json().error.code).toBe('CREATE_FAILED')

    mocks.branchService.create.mockResolvedValue(branch)
    const created = await app.inject({ method: 'POST', url: '/api/documents/d1/branches', payload: { name: 'main' } })
    expect(created.statusCode).toBe(201)
    expect(mocks.branchService.create).toHaveBeenCalledWith('d1', 'u1', 'main', undefined)
    await app.close()
  })

  it('returns the branch graph', async () => {
    const graph = { nodes: [], edges: [], branches: [] }
    mocks.branchService.getGraph.mockResolvedValue(graph)
    const app = await buildApp()
    const response = await app.inject({ method: 'GET', url: '/api/documents/d1/branches/graph' })
    expect(response.statusCode).toBe(200)
    expect(response.json()).toEqual(graph)
    await app.close()
  })

  it('gets a branch or 404', async () => {
    const app = await buildApp()
    mocks.branchService.get.mockResolvedValue(null)
    expect((await app.inject({ method: 'GET', url: '/api/branches/b1' })).statusCode).toBe(404)
    mocks.branchService.get.mockResolvedValue(branch)
    const found = await app.inject({ method: 'GET', url: '/api/branches/b1' })
    expect(found.statusCode).toBe(200)
    expect(found.json()).toEqual(branch)
    await app.close()
  })

  it('validates and renames a branch', async () => {
    const app = await buildApp()
    const missing = await app.inject({ method: 'PATCH', url: '/api/branches/b1', payload: {} })
    expect(missing.statusCode).toBe(400)
    mocks.branchService.rename.mockResolvedValue(null)
    const failed = await app.inject({ method: 'PATCH', url: '/api/branches/b1', payload: { name: 'main' } })
    expect(failed.statusCode).toBe(400)
    mocks.branchService.rename.mockResolvedValue(branch)
    const renamed = await app.inject({ method: 'PATCH', url: '/api/branches/b1', payload: { name: 'final' } })
    expect(renamed.statusCode).toBe(200)
    expect(mocks.branchService.rename).toHaveBeenCalledWith('b1', 'u1', 'final')
    await app.close()
  })

  it('merges a branch with 201, 409 or 400', async () => {
    const app = await buildApp()
    const missing = await app.inject({ method: 'POST', url: '/api/branches/b1/merge', payload: {} })
    expect(missing.statusCode).toBe(400)
    mocks.mergeService.merge.mockResolvedValue(null)
    const failed = await app.inject({ method: 'POST', url: '/api/branches/b1/merge', payload: { targetBranchId: 'b2' } })
    expect(failed.statusCode).toBe(400)
    mocks.mergeService.merge.mockResolvedValue({ merged: false, conflicts: [{ index: 0 }] })
    const conflict = await app.inject({ method: 'POST', url: '/api/branches/b1/merge', payload: { targetBranchId: 'b2' } })
    expect(conflict.statusCode).toBe(409)
    expect(conflict.json().conflicts).toHaveLength(1)
    mocks.mergeService.merge.mockResolvedValue({ merged: true, version: { id: 'v3' } })
    const merged = await app.inject({ method: 'POST', url: '/api/branches/b1/merge', payload: { targetBranchId: 'b2' } })
    expect(merged.statusCode).toBe(201)
    await app.close()
  })

  it('deletes a branch or explains the failure', async () => {
    const app = await buildApp()
    mocks.branchService.delete.mockResolvedValue(false)
    const failed = await app.inject({ method: 'DELETE', url: '/api/branches/b1' })
    expect(failed.statusCode).toBe(400)
    mocks.branchService.delete.mockResolvedValue(true)
    const deleted = await app.inject({ method: 'DELETE', url: '/api/branches/b1' })
    expect(deleted.statusCode).toBe(200)
    expect(deleted.json()).toEqual({ ok: true })
    await app.close()
  })
})
