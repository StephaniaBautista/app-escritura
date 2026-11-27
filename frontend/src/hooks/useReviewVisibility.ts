import { useCallback, useState } from 'react'
import { useSettingsStore } from '@/stores/settings-store'

export function useReviewVisibility(documentId: string | undefined) {
  const reviewEnabled = useSettingsStore((state) => state.settings?.uiPrefs.reviewEnabledByDefault === true)
  const [overrides, setOverrides] = useState<Record<string, boolean>>({})
  const key = documentId ?? ''
  const visible = overrides[key] ?? reviewEnabled

  const toggle = useCallback(() => {
    setOverrides((current) => ({ ...current, [key]: !(current[key] ?? reviewEnabled) }))
  }, [key, reviewEnabled])

  return { visible, toggle }
}
