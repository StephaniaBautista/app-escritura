import { useEffect, useRef, useCallback } from 'react'
import { useLocation } from 'react-router'
import { autoVersionApi } from '@/services/settings'
import { useSettingsStore } from '@/stores/settings-store'
import { useBranchStore } from '@/stores/branch-store'
import type { AutoVersionTrigger } from '@/types/settings'

const PERIODIC_TRIGGERS: AutoVersionTrigger[] = ['hourly', 'daily', 'weekly', 'monthly']
const TICK_MS = 60 * 1000

function getActiveBranchIdForDocument(documentId: string): string | undefined {
  const active = useBranchStore.getState().activeBranch
  return active?.documentId === documentId ? active.id : undefined
}

interface UseAutoVersionOptions {
  documentId: string | null
  hasUnsavedChanges: () => boolean
  onVersionCreated?: (trigger: AutoVersionTrigger) => void
}

export function useAutoVersion({ documentId, hasUnsavedChanges, onVersionCreated }: UseAutoVersionOptions) {
  const { settings, loadSettings } = useSettingsStore()
  const location = useLocation()

  const lastKeystrokeRef = useRef<number>(0)
  const inactivityTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const heartbeatRef = useRef<ReturnType<typeof setInterval> | null>(null)
  const documentIdRef = useRef<string | null>(null)
  const hasUnsavedChangesRef = useRef(hasUnsavedChanges)
  const onVersionCreatedRef = useRef(onVersionCreated)
  const exitingRef = useRef(false)

  useEffect(() => {
    documentIdRef.current = documentId
  }, [documentId])

  useEffect(() => {
    hasUnsavedChangesRef.current = hasUnsavedChanges
  }, [hasUnsavedChanges])

  useEffect(() => {
    onVersionCreatedRef.current = onVersionCreated
  }, [onVersionCreated])

  useEffect(() => {
    if (!settings) loadSettings()
  }, [settings, loadSettings])

  const checkTrigger = useCallback(async (trigger: AutoVersionTrigger): Promise<boolean> => {
    const docId = documentIdRef.current
    if (!docId) return false

    const triggerConfig = useSettingsStore.getState().getAutoVersionConfig()[trigger]
    if (!triggerConfig || !triggerConfig.enabled) return false

    if (trigger !== 'exit' && !hasUnsavedChangesRef.current()) return false

    try {
      const result = await autoVersionApi.check(
        docId,
        trigger,
        new Date().toISOString(),
        getActiveBranchIdForDocument(docId),
      )
      if (result.created) {
        onVersionCreatedRef.current?.(trigger)
      }
      return result.created === true
    } catch (err) {
      console.error(`[auto-version] Error checking ${trigger}:`, err)
      return false
    }
  }, [])

  const resetInactivityTimer = useCallback(() => {
    lastKeystrokeRef.current = Date.now()

    if (inactivityTimerRef.current) {
      clearTimeout(inactivityTimerRef.current)
    }

    const config = useSettingsStore.getState().getAutoVersionConfig()
    if (!config.inactivity.enabled) return

    inactivityTimerRef.current = setTimeout(() => {
      void checkTrigger('inactivity')
    }, config.inactivity.intervalMs)
  }, [checkTrigger])

  const handleKeystroke = useCallback(() => {
    resetInactivityTimer()
  }, [resetInactivityTimer])

  useEffect(() => {
    if (!documentId) return

    resetInactivityTimer()

    return () => {
      if (inactivityTimerRef.current) {
        clearTimeout(inactivityTimerRef.current)
      }
    }
  }, [documentId, resetInactivityTimer])

  useEffect(() => {
    if (!documentId) return

    const tick = async () => {
      const config = useSettingsStore.getState().getAutoVersionConfig()
      for (const trigger of PERIODIC_TRIGGERS) {
        if (!config[trigger].enabled) continue
        if (await checkTrigger(trigger)) break
      }
    }

    const timer = setInterval(() => { void tick() }, TICK_MS)
    return () => clearInterval(timer)
  }, [documentId, checkTrigger])

  useEffect(() => {
    if (!documentId) return

    exitingRef.current = false

    const sendExit = () => {
      if (exitingRef.current) return
      exitingRef.current = true

      if (!hasUnsavedChangesRef.current()) return
      const docId = documentIdRef.current
      if (!docId) return
      if (!useSettingsStore.getState().getAutoVersionConfig().exit.enabled) return

      const body = JSON.stringify({
        trigger: 'exit',
        lastActivityAt: new Date().toISOString(),
        branchId: getActiveBranchIdForDocument(docId),
      })

      if (typeof navigator.sendBeacon === 'function') {
        navigator.sendBeacon(`/api/auto-version/check/${docId}`, new Blob([body], { type: 'application/json' }))
        return
      }

      fetch(`/api/auto-version/check/${docId}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body,
        keepalive: true,
      }).catch(() => {})
    }

    window.addEventListener('beforeunload', sendExit)
    window.addEventListener('pagehide', sendExit)

    return () => {
      window.removeEventListener('beforeunload', sendExit)
      window.removeEventListener('pagehide', sendExit)
      sendExit()
    }
  }, [documentId, location.pathname])

  useEffect(() => {
    if (!documentId) return

    heartbeatRef.current = setInterval(() => {
      const docId = documentIdRef.current
      if (!docId) return
      const elapsed = Date.now() - lastKeystrokeRef.current
      if (elapsed < 60 * 1000) {
        autoVersionApi.updateActivity(docId, new Date().toISOString()).catch(() => {})
      }
    }, 30 * 1000)

    return () => {
      if (heartbeatRef.current) clearInterval(heartbeatRef.current)
    }
  }, [documentId])

  return { handleKeystroke }
}
