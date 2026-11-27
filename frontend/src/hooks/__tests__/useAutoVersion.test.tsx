import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { act, renderHook } from '@testing-library/react'
import { StrictMode } from 'react'
import { useAutoVersion } from '../useAutoVersion'

const { state, api } = vi.hoisted(() => ({
  state: {
    config: {
      inactivity: { enabled: false, intervalMs: 300000 },
      exit: { enabled: true },
      hourly: { enabled: true, intervalMs: 3600000 },
      daily: { enabled: false, intervalMs: 86400000 },
      weekly: { enabled: false, intervalMs: 604800000 },
      monthly: { enabled: false, intervalMs: 2592000000 },
    },
  },
  api: {
    check: vi.fn((..._args: unknown[]) => Promise.resolve({ created: true })),
    updateActivity: vi.fn((..._args: unknown[]) => Promise.resolve({ ok: true })),
  },
}))

vi.mock('@/services/settings', () => ({ autoVersionApi: api }))

vi.mock('@/stores/settings-store', () => ({
  useSettingsStore: Object.assign(
    () => ({ settings: { autoVersion: state.config }, loadSettings: () => undefined }),
    { getState: () => ({ getAutoVersionConfig: () => state.config }) },
  ),
}))

vi.mock('@/stores/branch-store', () => ({
  useBranchStore: { getState: () => ({ activeBranch: null }) },
}))

vi.mock('react-router', () => ({ useLocation: () => ({ pathname: '/app/editor/p1/d1' }) }))

describe('useAutoVersion', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.clearAllMocks()
    state.config = {
      inactivity: { enabled: false, intervalMs: 300000 },
      exit: { enabled: true },
      hourly: { enabled: true, intervalMs: 3600000 },
      daily: { enabled: false, intervalMs: 86400000 },
      weekly: { enabled: false, intervalMs: 604800000 },
      monthly: { enabled: false, intervalMs: 2592000000 },
    }
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('dispara el trigger periódico aunque el componente se re-renderice', async () => {
    const onCreated = vi.fn()
    const { rerender } = renderHook(
      ({ revision }) => useAutoVersion({
        documentId: 'doc-1',
        hasUnsavedChanges: () => true,
        onVersionCreated: () => onCreated(revision),
      }),
      { initialProps: { revision: 0 } },
    )

    await act(async () => { await vi.advanceTimersByTimeAsync(30000) })
    expect(api.check).not.toHaveBeenCalled()

    rerender({ revision: 1 })

    await act(async () => { await vi.advanceTimersByTimeAsync(30000) })

    expect(api.check).toHaveBeenCalledTimes(1)
    expect(api.check.mock.calls[0][0]).toBe('doc-1')
    expect(api.check.mock.calls[0][1]).toBe('hourly')
    expect(onCreated).toHaveBeenCalledWith(1)
  })

  it('no encadena otros triggers periódicos cuando uno ya creó la versión', async () => {
    state.config.daily.enabled = true
    renderHook(() => useAutoVersion({ documentId: 'doc-1', hasUnsavedChanges: () => true }))

    await act(async () => { await vi.advanceTimersByTimeAsync(60000) })

    expect(api.check).toHaveBeenCalledTimes(1)
    expect(api.check.mock.calls[0][1]).toBe('hourly')
  })

  it('no consulta cuando el trigger está desactivado', async () => {
    state.config.hourly.enabled = false
    renderHook(() => useAutoVersion({ documentId: 'doc-1', hasUnsavedChanges: () => true }))

    await act(async () => { await vi.advanceTimersByTimeAsync(120000) })

    expect(api.check).not.toHaveBeenCalled()
  })

  it('envía la versión de salida al desmontar, también con StrictMode', async () => {
    const sendBeacon = vi.fn()
    Object.defineProperty(navigator, 'sendBeacon', { configurable: true, value: sendBeacon })

    let changed = false
    const { unmount } = renderHook(
      () => useAutoVersion({ documentId: 'doc-1', hasUnsavedChanges: () => changed }),
      { wrapper: StrictMode },
    )
    changed = true

    unmount()

    expect(sendBeacon).toHaveBeenCalledTimes(1)
    expect(sendBeacon.mock.calls[0][0]).toBe('/api/auto-version/check/doc-1')
    expect(String(sendBeacon.mock.calls[0][1])).toContain('[object Blob]')
  })

  it('no envía versión de salida sin cambios pendientes', async () => {
    const sendBeacon = vi.fn()
    Object.defineProperty(navigator, 'sendBeacon', { configurable: true, value: sendBeacon })

    const { unmount } = renderHook(
      () => useAutoVersion({ documentId: 'doc-1', hasUnsavedChanges: () => false }),
    )

    unmount()

    expect(sendBeacon).not.toHaveBeenCalled()
  })
})
