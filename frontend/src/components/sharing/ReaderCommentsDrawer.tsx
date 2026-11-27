import { useCallback, useEffect, useState } from 'react'
import { useNavigate } from 'react-router'
import { useTranslation } from 'react-i18next'
import { Check, ExternalLink, MessageSquare, RotateCcw, X } from 'lucide-react'
import { ErrorMessage } from '@/components/ui/ErrorMessage'
import { useSharedInboxStore } from '@/stores/shared-inbox-store'
import { commentEditorPath, commentsForDocument, unresolvedCount } from './inbox-groups'
import type { SharedInboxItem } from '@/services/sharing'
import './reader-comments.css'

export function ReaderCommentsDrawer() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const comments = useSharedInboxStore((state) => state.comments)
  const loading = useSharedInboxStore((state) => state.loading)
  const error = useSharedInboxStore((state) => state.error)
  const load = useSharedInboxStore((state) => state.load)
  const markSeen = useSharedInboxStore((state) => state.markSeen)
  const setResolved = useSharedInboxStore((state) => state.setResolved)
  const documentId = useSharedInboxStore((state) => state.panelDocumentId)
  const documentTitle = useSharedInboxStore((state) => state.panelDocumentTitle)
  const parentTitle = useSharedInboxStore((state) => state.panelParentTitle)
  const closePanel = useSharedInboxStore((state) => state.closePanel)
  const [showResolved, setShowResolved] = useState(false)

  const open = documentId !== null

  const close = useCallback(() => {
    void markSeen()
    closePanel()
  }, [markSeen, closePanel])

  useEffect(() => {
    if (!documentId) return
    void load()
    void markSeen()
  }, [documentId, load, markSeen])

  useEffect(() => {
    if (!open) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') close()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, close])

  const scoped = documentId ? commentsForDocument(comments, documentId) : []
  const visible = scoped.filter((comment) => showResolved || !comment.resolved)
  const pending = unresolvedCount(scoped)
  const scopeLine = documentTitle && parentTitle && parentTitle !== documentTitle
    ? `${documentTitle} · ${t('sharingApp.inboxIn')} ${parentTitle}`
    : documentTitle

  return (
    <aside
      className="inbox-dock"
      data-open={open}
      aria-hidden={!open}
      aria-label={t('sharingApp.inboxTitle')}
      inert={!open}
      data-testid="reader-comments-drawer"
    >
      <header className="inbox-dock__head">
        <MessageSquare className="inbox-dock__icon h-4 w-4" aria-hidden="true" />
        <div className="inbox-dock__heading">
          <h2 className="inbox-dock__title">{t('sharingApp.inboxTitle')}</h2>
          {scopeLine && <p className="inbox-dock__scope">{scopeLine}</p>}
        </div>
        <button type="button" className="inbox-dock__close" onClick={close} aria-label={t('sharingApp.closePanel')}>
          <X className="h-4 w-4" />
        </button>
      </header>

      <div className="inbox-dock__filters">
        <span className="inbox-dock__count">{t('sharingApp.inboxUnresolved', { total: pending })}</span>
        <label className="inbox-dock__toggle">
          <input
            type="checkbox"
            checked={showResolved}
            onChange={(event) => setShowResolved(event.target.checked)}
          />
          {t('sharingApp.inboxShowResolved')}
        </label>
      </div>

      <div className="inbox-dock__body">
        <ErrorMessage message={error} />

        {loading && scoped.length === 0 && (
          <p className="inbox-dock__status">{t('common.loading')}</p>
        )}

        {!loading && scoped.length === 0 && (
          <div className="inbox-empty">
            <MessageSquare className="inbox-empty__icon h-5 w-5" aria-hidden="true" />
            <p className="inbox-empty__title">{t('sharingApp.inboxScopedEmptyTitle')}</p>
            <p className="inbox-empty__body">{t('sharingApp.inboxScopedEmptyBody')}</p>
          </div>
        )}

        {!loading && scoped.length > 0 && visible.length === 0 && (
          <div className="inbox-empty">
            <MessageSquare className="inbox-empty__icon h-5 w-5" aria-hidden="true" />
            <p className="inbox-empty__title">{t('sharingApp.inboxAllResolved')}</p>
          </div>
        )}

        {visible.map((comment) => (
          <InboxComment
            key={comment.id}
            comment={comment}
            onOpen={() => {
              navigate(commentEditorPath(comment))
              close()
            }}
            onToggleResolved={() => { void setResolved(comment.token, comment.id, !comment.resolved) }}
          />
        ))}
      </div>
    </aside>
  )
}

function InboxComment({
  comment,
  onOpen,
  onToggleResolved,
}: {
  comment: SharedInboxItem
  onOpen: () => void
  onToggleResolved: () => void
}) {
  const { t, i18n } = useTranslation()
  const date = new Date(comment.createdAt).toLocaleString(i18n.language, {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  })
  const anchor = comment.orphan ? null : comment.effectiveBlockIndex
  const anchorable = anchor !== null
  const location = anchor === null
    ? t('sharingApp.inboxOrphan')
    : t('sharingApp.inboxParagraph', { n: anchor + 1 })

  return (
    <article className={`inbox-item${comment.resolved ? ' inbox-item--resolved' : ''}`}>
      <div className="inbox-item__head">
        <span className="inbox-item__author">{comment.authorName}</span>
        <time className="inbox-item__time" dateTime={comment.createdAt}>{date}</time>
      </div>
      <p className="inbox-item__where">{location}</p>
      {comment.quote && <p className="inbox-item__quote">«{comment.quote}»</p>}
      <p className="inbox-item__body">{comment.body}</p>
      <div className="inbox-item__actions">
        <button type="button" className="inbox-item__action" onClick={onOpen}>
          <ExternalLink className="h-3 w-3" />
          {anchorable ? t('sharingApp.inboxGoToParagraph') : t('sharingApp.inboxOpenDocument')}
        </button>
        <button type="button" className="inbox-item__action" onClick={onToggleResolved}>
          {comment.resolved ? <RotateCcw className="h-3 w-3" /> : <Check className="h-3 w-3" />}
          {comment.resolved ? t('sharingApp.unresolve') : t('sharingApp.resolve')}
        </button>
        {comment.resolved && <span className="inbox-item__badge">{t('sharingApp.resolved')}</span>}
      </div>
    </article>
  )
}
