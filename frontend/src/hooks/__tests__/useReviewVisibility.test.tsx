import { act, renderHook } from '@testing-library/react'
import { beforeEach, describe, expect, it } from 'vitest'
import { useReviewVisibility } from '../useReviewVisibility'
import { useSettingsStore } from '@/stores/settings-store'
import type { UserSettings } from '@/types/settings'

function makeSettings(reviewEnabledByDefault: boolean): UserSettings {
  return {
    id: 's1', userId: 'u1', theme: 'system', language: 'es',
    autoVersion: {
      inactivity: { enabled: true, intervalMs: 300000 },
      exit: { enabled: true },
      hourly: { enabled: true, intervalMs: 3600000 },
      daily: { enabled: true, intervalMs: 86400000 },
      weekly: { enabled: true, intervalMs: 604800000 },
      monthly: { enabled: true, intervalMs: 2592000000 },
    },
    uiPrefs: { reviewEnabledByDefault },
  }
}

describe('useReviewVisibility', () => {
  beforeEach(() => {
    useSettingsStore.setState({ settings: null, loading: false, error: null })
  })

  it('starts hidden when review is off in settings', () => {
    useSettingsStore.setState({ settings: makeSettings(false) })
    const { result } = renderHook(() => useReviewVisibility('d1'))
    expect(result.current.visible).toBe(false)
  })

  it('starts visible when review is on in settings', () => {
    useSettingsStore.setState({ settings: makeSettings(true) })
    const { result } = renderHook(() => useReviewVisibility('d1'))
    expect(result.current.visible).toBe(true)
  })

  it('follows the setting when settings finish loading', () => {
    const { result } = renderHook(() => useReviewVisibility('d1'))
    expect(result.current.visible).toBe(false)
    act(() => { useSettingsStore.setState({ settings: makeSettings(true) }) })
    expect(result.current.visible).toBe(true)
  })

  it('keeps the manual toggle after settings change', () => {
    useSettingsStore.setState({ settings: makeSettings(false) })
    const { result } = renderHook(() => useReviewVisibility('d1'))
    act(() => { result.current.toggle() })
    expect(result.current.visible).toBe(true)
    act(() => { useSettingsStore.setState({ settings: makeSettings(false) }) })
    expect(result.current.visible).toBe(true)
  })

  it('lets the manual toggle close the rail when the setting is on', () => {
    useSettingsStore.setState({ settings: makeSettings(true) })
    const { result } = renderHook(() => useReviewVisibility('d1'))
    act(() => { result.current.toggle() })
    expect(result.current.visible).toBe(false)
  })

  it('uses the configured default on another document', () => {
    useSettingsStore.setState({ settings: makeSettings(false) })
    const { result, rerender } = renderHook(({ id }) => useReviewVisibility(id), { initialProps: { id: 'd1' } })
    act(() => { result.current.toggle() })
    expect(result.current.visible).toBe(true)
    rerender({ id: 'd2' })
    expect(result.current.visible).toBe(false)
  })
})
