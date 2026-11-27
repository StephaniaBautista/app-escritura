import { useEffect, useMemo, useState, useRef, useCallback } from 'react'
import { useParams, useNavigate, useSearchParams } from 'react-router'
import { useTranslation } from 'react-i18next'
import { Plus, FileText, BookOpen, FolderOpen, History, Download, MessageSquare } from 'lucide-react'
import { useDocumentStore } from '@/stores/document-store'
import { useToastStore } from '@/stores/toast-store'
import { useActivityStore } from '@/stores/activity-store'
import { useSettingsStore } from '@/stores/settings-store'
import { useSharedInboxStore } from '@/stores/shared-inbox-store'
import { commentsForDocument } from '@/components/sharing/inbox-groups'
import { getDocumentRootId, getDocumentTabs, getFirstTabId } from '@/lib/document-tabs'
import { DocumentEditor } from '@/components/editor/DocumentEditor'
import { Sidebar } from '@/components/sidebar/Sidebar'
import { PostItWall } from '@/components/editor/PostItWall'
import { VersionsPanel } from '@/components/editor/VersionsPanel'
import { ErrorMessage } from '@/components/ui/ErrorMessage'
import { InlineCreateInput } from '@/components/ui/InlineCreateInput'
import { EditableTitle } from '@/components/ui/EditableTitle'
import { LoadingState } from '@/components/ui/LoadingState'
import { ReviewToggle } from '@/components/ai/DocumentReview'
import { EditorReviewPanel } from '@/components/ai/EditorReviewPanel'
import { ExportPanel } from '@/components/export/ExportPanel'
import type { AiSuggestion } from '@/types/ai'
import { useAutoVersion } from '@/hooks/useAutoVersion'
import { useReviewVisibility } from '@/hooks/useReviewVisibility'

let lastLoadedEditorProjectId: string | null = null

export function EditorPage() {
  const { projectId, documentId } = useParams<{ projectId: string; documentId?: string }>()
  const [searchParams] = useSearchParams()
  const navigate = useNavigate()
  const { t } = useTranslation()
  const {
    currentProject,
    currentDocument,
    documentTree,
    isLoading,
    error,
    selectProject,
    loadDocument,
    createDocument,
    updateDocument,
  } = useDocumentStore()

  const inboxComments = useSharedInboxStore((state) => state.comments)
  const inboxScope = useSharedInboxStore((state) => state.panelDocumentId)
  const openInbox = useSharedInboxStore((state) => state.openPanel)
  const closeInbox = useSharedInboxStore((state) => state.closePanel)
  useEffect(() => () => { closeInbox() }, [closeInbox])

  const pendingComments = useMemo(() => {
    if (!currentDocument) return 0
    return commentsForDocument(inboxComments, currentDocument.id).filter((comment) => !comment.resolved).length
  }, [inboxComments, currentDocument])

  const [aiDraft, setAiDraft] = useState<{ documentId: string; text: string } | null>(null)
  const [aiSuggestions, setAiSuggestions] = useState<AiSuggestion[]>([])
  const [aiReveal, setAiReveal] = useState<{ suggestion: AiSuggestion; sequence: number } | null>(null)
  const { visible: reviewVisible, toggle: toggleReviewVisibility } = useReviewVisibility(documentId)
  const [reviewActive, setReviewActive] = useState(() => useSettingsStore.getState().getUiPrefs().reviewEnabledByDefault === true)
  const onDraftChange = useCallback((text: string) => {
    if (documentId) setAiDraft({ documentId, text })
  }, [documentId])
  const onSuggestionsChange = useCallback((suggestions: AiSuggestion[]) => {
    setAiSuggestions(suggestions)
  }, [])
  const onRevealSuggestion = useCallback((suggestion: AiSuggestion) => {
    setAiReveal((previous) => ({ suggestion, sequence: (previous?.sequence ?? 0) + 1 }))
  }, [])
  const onReviewActiveChange = useCallback((active: boolean) => {
    setReviewActive(active)
  }, [])
  const [showNewDoc, setShowNewDoc] = useState(false)
  const [showPanel, setShowPanel] = useState(false)
  const [showExport, setShowExport] = useState(false)
  const [localError, setLocalError] = useState<string | null>(null)
  const hasChangesRef = useRef(false)
  const { addActivity } = useActivityStore()
  const activityThrottleRef = useRef<{ docId: string; at: number } | null>(null)

  const draftContent = aiDraft && aiDraft.documentId === documentId ? aiDraft.text : undefined
  const focusBlockParam = searchParams.get('commentBlock')
  const parsedFocusBlock = focusBlockParam !== null && /^\d+$/.test(focusBlockParam) ? Number(focusBlockParam) : null
  const focusBlock = parsedFocusBlock !== null && Number.isSafeInteger(parsedFocusBlock) ? parsedFocusBlock : null
  const focusKey = focusBlock === null
    ? null
    : `${searchParams.get('commentId') ?? ''}:${focusBlock}:${searchParams.get('commentAt') ?? ''}`

  const hasUnsavedChanges = useCallback(() => hasChangesRef.current, [])

  const recordEditActivity = useCallback(() => {
    if (!currentDocument) return
    const docId = currentDocument.id
    const now = Date.now()
    const prev = activityThrottleRef.current
    if (prev && prev.docId === docId && now - prev.at < 60_000) return
    activityThrottleRef.current = { docId, at: now }
    addActivity({
      type: 'document_edited',
      title: currentDocument.title,
      folderId: projectId,
      documentId: docId,
    })
  }, [addActivity, currentDocument, projectId])

  const { handleKeystroke } = useAutoVersion({
    documentId: documentId ?? null,
    hasUnsavedChanges,
    onVersionCreated: () => {
      useToastStore.getState().success(t('versions.created'))
    },
  })

  useEffect(() => {
    if (projectId && projectId !== lastLoadedEditorProjectId) {
      lastLoadedEditorProjectId = projectId
      selectProject(projectId)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [projectId])

  useEffect(() => {
    if (documentId) {
      loadDocument(documentId)
      hasChangesRef.current = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [documentId])

  useEffect(() => {
    if (!projectId || !currentDocument || currentDocument.type !== 'document') return
    if (documentId && documentId !== currentDocument.id) return
    const firstTabId = getFirstTabId(documentTree, currentDocument.id)
    if (firstTabId) {
      navigate(`/app/editor/${projectId}/${firstTabId}`, { replace: true })
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [projectId, currentDocument, documentTree, documentId])

  const handleCreateDocument = async (title: string) => {
    if (!projectId) return
    setLocalError(null)
    try {
      const doc = await createDocument({
        title,
        type: 'document',
        projectId,
      })
      setShowNewDoc(false)
      const firstTabId = getFirstTabId(useDocumentStore.getState().documentTree, doc.id)
      navigate(`/app/editor/${projectId}/${firstTabId ?? doc.id}`)
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Error al crear el documento'
      setLocalError(message)
    }
  }

  if (!projectId) {
    return (
      <div className="flex-1 flex items-center justify-center" style={{ background: 'var(--color-background)' }}>
        <div className="text-center">
          <FolderOpen className="w-12 h-12 mx-auto mb-4" style={{ color: 'var(--color-ink-faint)' }} />
          <h2 className="text-lg font-medium mb-2" style={{ color: 'var(--color-ink)' }}>
            Selecciona un proyecto
          </h2>
          <p className="text-sm" style={{ color: 'var(--color-ink-light)' }}>
            Elige un proyecto de la barra lateral o crea uno nuevo
          </p>
        </div>
      </div>
    )
  }

  const renderContent = () => {
    if (isLoading && !currentProject) {
      return (
        <div className="flex-1 flex items-center justify-center" style={{ background: 'var(--color-background)' }}>
          <LoadingState />
        </div>
      )
    }

    if (!documentId || !currentDocument) {
      return (
        <div className="flex-1 flex items-center justify-center" style={{ background: 'var(--color-background)' }}>
          <div className="text-center">
            <FileText className="w-12 h-12 mx-auto mb-4" style={{ color: 'var(--color-ink-faint)' }} />
            <h2 className="text-lg font-medium mb-2" style={{ color: 'var(--color-ink)' }}>
              {currentProject?.name || 'Proyecto'}
            </h2>
            <p className="text-sm mb-6" style={{ color: 'var(--color-ink-light)' }}>
              Selecciona un documento de la barra lateral o crea uno nuevo
            </p>
            <button
              onClick={() => setShowNewDoc(true)}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg text-sm font-medium text-white transition-all hover:opacity-90"
              style={{ background: 'var(--color-accent)' }}
            >
              <Plus className="w-4 h-4" />
              Nuevo Documento
            </button>

            <ErrorMessage message={localError || error} />

            {showNewDoc && (
              <div className="mt-4 max-w-sm mx-auto">
                <InlineCreateInput
                  placeholder="Título del documento..."
                  onSubmit={handleCreateDocument}
                  onCancel={() => setShowNewDoc(false)}
                />
              </div>
            )}
          </div>
        </div>
      )
    }

    if (currentDocument.type === 'document') {
      const hasTabs = getDocumentTabs(documentTree, currentDocument.id).length > 0
      if (hasTabs) {
        return (
          <div className="flex-1 flex items-center justify-center" style={{ background: 'var(--color-background)' }}>
            <LoadingState />
          </div>
        )
      }
      return (
        <div className="flex-1 flex items-center justify-center" style={{ background: 'var(--color-background)' }}>
          <div className="text-center">
            <FileText className="w-12 h-12 mx-auto mb-4" style={{ color: 'var(--color-ink-faint)' }} />
            <h2 className="text-lg font-medium mb-2" style={{ color: 'var(--color-ink)' }}>
              {currentProject?.name || 'Proyecto'}
            </h2>
            <p className="text-sm mb-6" style={{ color: 'var(--color-ink-light)' }}>
              Selecciona un documento de la barra lateral o crea uno nuevo
            </p>
            <button
              onClick={() => setShowNewDoc(true)}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg text-sm font-medium text-white transition-all hover:opacity-90"
              style={{ background: 'var(--color-accent)' }}
            >
              <Plus className="w-4 h-4" />
              Nuevo Documento
            </button>
          </div>
        </div>
      )
    }

    if (currentDocument.id !== documentId) {
      return (
        <div className="flex-1 flex items-center justify-center" style={{ background: 'var(--color-background)' }}>
          <LoadingState />
        </div>
      )
    }

    return (
      <>
        <div className="border-b px-8 py-3 flex items-center gap-3" style={{ borderColor: 'var(--color-paper-lines)' }}>
          <BookOpen className="w-4 h-4" style={{ color: 'var(--color-ink-faint)' }} />
          <div className="flex-1 min-w-0">
            <EditableTitle
              title={currentDocument.title}
              onSave={(newTitle) => updateDocument(currentDocument.id, { title: newTitle })}
              className="text-lg font-semibold"
              style={{ color: 'var(--color-ink)' }}
              tag="h1"
            />
            {currentDocument.parent && (
              <p className="text-xs" style={{ color: 'var(--color-ink-faint)' }}>
                en {currentDocument.parent.title}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={() => {
              if (inboxScope === currentDocument.id) {
                closeInbox()
                return
              }
              openInbox({
                id: currentDocument.id,
                title: currentDocument.title,
                parentTitle: currentDocument.parent?.title ?? null,
              })
            }}
            className="flex items-center gap-2 px-3 py-2 rounded-lg text-sm font-medium transition-colors hover:opacity-80 flex-shrink-0"
            style={{
              color: inboxScope === currentDocument.id ? 'var(--color-accent)' : 'var(--color-ink-light)',
              border: '1px solid var(--color-paper-lines)',
              background: inboxScope === currentDocument.id ? 'var(--color-accent-light)' : 'transparent',
            }}
            title={t('sharingApp.inboxTitle')}
            aria-label={t('sharingApp.inboxTitle')}
            aria-pressed={inboxScope === currentDocument.id}
          >
            <MessageSquare className="w-4 h-4" />
            <span className="hidden sm:inline">{t('sharingApp.comments')}</span>
            {pendingComments > 0 && (
              <span
                className="inline-flex h-[1.05rem] min-w-[1.05rem] items-center justify-center rounded-full px-1 text-[0.65rem] font-bold"
                style={{ background: 'var(--color-accent)', color: 'var(--color-paper)', fontFamily: 'var(--font-mono)' }}
              >
                {pendingComments > 99 ? '99+' : pendingComments}
              </span>
            )}
          </button>
          <ReviewToggle
            visible={reviewVisible}
            active={reviewActive}
            onToggleVisibility={toggleReviewVisibility}
          />
          <button
            type="button"
            onClick={() => setShowExport(true)}
            className="flex items-center gap-2 px-3 py-2 rounded-lg text-sm font-medium transition-colors hover:opacity-80 flex-shrink-0"
            style={{ color: 'var(--color-ink-light)', border: '1px solid var(--color-paper-lines)' }}
            title={t('exportApp.title')}
            aria-label={t('exportApp.title')}
          >
            <Download className="w-4 h-4" />
            <span className="hidden sm:inline">{t('exportApp.title')}</span>
          </button>
          <button
            type="button"
            onClick={() => setShowPanel(true)}
            className="flex items-center gap-2 px-3 py-2 rounded-lg text-sm font-medium transition-colors hover:opacity-80 flex-shrink-0"
            style={{ color: 'var(--color-ink-light)', border: '1px solid var(--color-paper-lines)' }}
            title={t('versions.title')}
            aria-label={t('versions.title')}
          >
            <History className="w-4 h-4" />
            <span className="hidden sm:inline">{t('versions.title')}</span>
          </button>
        </div>

        <div className="flex-1 flex overflow-hidden">
          <div className="flex-1 min-w-0 overflow-hidden">
            <DocumentEditor
              key={currentDocument.id}
              documentId={currentDocument.id}
              onContentChange={onDraftChange}
              suggestions={aiSuggestions}
              revealSuggestion={aiReveal}
              initialContent={currentDocument.content as Record<string, unknown>}
              focusBlock={focusBlock}
              focusKey={focusKey}
              onKeystroke={() => {
                hasChangesRef.current = true
                handleKeystroke()
                recordEditActivity()
              }}
            />
          </div>
          {projectId && documentId && (
            <EditorReviewPanel
              key={documentId}
              projectId={projectId}
              documentId={documentId}
              draftContent={draftContent}
              visible={reviewVisible}
              onActiveChange={onReviewActiveChange}
              onSuggestionsChange={onSuggestionsChange}
              onReveal={onRevealSuggestion}
            />
          )}
          <PostItWall
            documentId={currentDocument.id}
            rootDocumentId={getDocumentRootId(documentTree, currentDocument.id) ?? currentDocument.id}
            projectId={projectId}
          />
        </div>

        {showPanel && (
          <VersionsPanel
            documentId={currentDocument.id}
            onClose={() => setShowPanel(false)}
          />
        )}

        <ExportPanel
          documentId={currentDocument.id}
          documentTitle={currentDocument.title}
          hasChildren={documentTree.some((doc) => doc.parentId === currentDocument.id)}
          isOpen={showExport}
          onClose={() => setShowExport(false)}
        />
      </>
    )
  }

  return (
    <div className="flex h-full overflow-hidden" style={{ background: 'var(--color-background)' }}>
      <Sidebar />
      <div className="flex-1 flex flex-col overflow-hidden">
        {renderContent()}
      </div>
    </div>
  )
}
