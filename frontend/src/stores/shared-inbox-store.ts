import { create } from 'zustand'
import { sharingApi, type SharedInboxItem } from '@/services/sharing'
import { useSettingsStore } from '@/stores/settings-store'

interface SharedInboxScope {
  id: string
  title: string
  parentTitle?: string | null
}

interface SharedInboxState {
  comments: SharedInboxItem[]
  loading: boolean
  error: string | null
  loadedAt: string | null
  panelDocumentId: string | null
  panelDocumentTitle: string | null
  panelParentTitle: string | null
  load: () => Promise<void>
  markSeen: () => Promise<void>
  setResolved: (token: string, commentId: string, resolved: boolean) => Promise<void>
  openPanel: (scope: SharedInboxScope) => void
  closePanel: () => void
}

export const useSharedInboxStore = create<SharedInboxState>()((set) => ({
  comments: [],
  loading: false,
  error: null,
  loadedAt: null,
  panelDocumentId: null,
  panelDocumentTitle: null,
  panelParentTitle: null,

  openPanel: ({ id, title, parentTitle = null }) => {
    set({ panelDocumentId: id, panelDocumentTitle: title, panelParentTitle: parentTitle })
  },

  closePanel: () => {
    set({ panelDocumentId: null, panelDocumentTitle: null, panelParentTitle: null })
  },

  load: async () => {
    set({ loading: true })
    try {
      const comments = await sharingApi.inbox()
      set({ comments, loading: false, error: null, loadedAt: new Date().toISOString() })
    } catch (error: unknown) {
      set({
        loading: false,
        error: error instanceof Error ? error.message : 'No se pudieron cargar los comentarios',
      })
    }
  },

  markSeen: async () => {
    const seenAt = new Date().toISOString()
    await useSettingsStore.getState().updateSettings({ uiPrefs: { sharedInboxSeenAt: seenAt } }).catch(() => undefined)
  },

  setResolved: async (token: string, commentId: string, resolved: boolean) => {
    await sharingApi.resolveComment(token, commentId, resolved)
    set((state) => ({
      comments: state.comments.map((comment) => (
        comment.id === commentId ? { ...comment, resolved } : comment
      )),
    }))
  },
}))
