import { useCallback, useEffect, useState } from 'react'
import { Link, useParams } from 'react-router'
import { useTranslation } from 'react-i18next'
import { ChevronDown, ChevronLeft, ChevronRight } from 'lucide-react'
import { ConfirmDialog } from '@/components/ui/ConfirmDialog'
import { ErrorMessage } from '@/components/ui/ErrorMessage'
import { LoadingState } from '@/components/ui/LoadingState'
import { SharedBlocks, type BlockSelection } from '@/components/sharing/SharedBlocks'
import { readerPages } from '@/components/sharing/reader-pages'
import {
  sharingApi,
  type SharedComment,
  type SharedDocument,
} from '@/services/sharing'
import { useAuthStore } from '@/stores/auth-store'
import '@/components/sharing/shared-reader.css'
import '@/components/sharing/shared-comments.css'

export function SharedDocumentPage() {
  const { token = '' } = useParams()
  const { t } = useTranslation()
  const { user, checkSession, isInitialized } = useAuthStore()
  const [doc, setDoc] = useState<SharedDocument | null>(null)
  const [comments, setComments] = useState<SharedComment[]>([])
  const [selection, setSelection] = useState<BlockSelection | null>(null)
  const [activeKey, setActiveKey] = useState<string | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<string | null>(null)
  const [loadedToken, setLoadedToken] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const loading = loadedToken !== token

  useEffect(() => {
    if (!isInitialized) void checkSession()
  }, [checkSession, isInitialized])

  useEffect(() => {
    let cancelled = false
    sharingApi.readShared(token)
      .then((data) => {
        if (cancelled) return
        setDoc(data)
        setComments(data.comments)
        setSelection(null)
        setActiveKey(null)
        setError(null)
      })
      .catch((err: unknown) => {
        if (!cancelled) setError(err instanceof Error ? err.message : String(err))
      })
      .finally(() => { if (!cancelled) setLoadedToken(token) })
    return () => { cancelled = true }
  }, [token])

  useEffect(() => {
    if (!doc || !user) return
    sharingApi.recordView(token).catch(() => undefined)
  }, [doc, token, user])

  const handleSend = useCallback(async (input: { pageId: string | null; blockIndex: number; body: string; authorName: string }) => {
    const comment = await sharingApi.addComment(token, input)
    setComments((rows) => [...rows, comment])
  }, [token])

  const handleResolve = useCallback(async (commentId: string, resolved: boolean) => {
    await sharingApi.resolveComment(token, commentId, resolved)
    setComments((rows) => rows.map((row) => (row.id === commentId ? { ...row, resolved } : row)))
  }, [token])

  const removeComment = useCallback(async (commentId: string) => {
    await sharingApi.deleteComment(token, commentId)
    setComments((rows) => rows.filter((row) => row.id !== commentId))
  }, [token])

  const selectBlock = useCallback((pageId: string | null, blockIndex: number) => {
    setSelection({ pageId, blockIndex })
  }, [])

  const closeBubble = useCallback(() => setSelection(null), [])

  const goToPage = useCallback((key: string) => {
    setActiveKey(key)
    setSelection(null)
  }, [])

  if (loading) return <LoadingState />

  if (error || !doc) {
    return (
      <div className="reader flex flex-col items-center justify-center gap-4 p-8">
        <ErrorMessage message={error ?? t('sharingApp.commentFailed')} />
        <Link to="/" className="reader__back">{t('sharingApp.backToApp')}</Link>
      </div>
    )
  }

  const commentsEnabled = doc.allowComments
  const ownerInitial = doc.ownerName.trim().charAt(0) || '?'
  const totalBlocks = doc.blocks.length + doc.children.reduce((sum, child) => sum + child.blocks.length, 0)
  const meta = doc.children.length > 0
    ? t('sharingApp.subpagesCount', { count: doc.children.length })
    : totalBlocks > 0 ? t('sharingApp.paragraphCount', { count: totalBlocks }) : null
  const pages = readerPages(doc, t('sharingApp.start'))
  const foundIndex = pages.findIndex((page) => page.key === activeKey)
  const pageIndex = foundIndex >= 0 ? foundIndex : 0
  const activePage = pages[pageIndex]
  const orphans = commentsEnabled && activePage
    ? comments.filter((comment) => comment.orphan && comment.pageId === activePage.pageId)
    : []
  const defaultAuthorName = user?.name ?? ''
  const previousPage = pageIndex > 0 ? pages[pageIndex - 1] : null
  const nextPage = pageIndex < pages.length - 1 ? pages[pageIndex + 1] : null

  return (
    <div className="reader">
      <header className="reader__masthead">
        <div className="reader__masthead-inner">
          <div>
            <h1 className="reader__title">{doc.title}</h1>
            <p className="reader__byline">
              <span className="reader__avatar" aria-hidden="true">{ownerInitial}</span>
              <span>{t('sharingApp.sharedBy', { owner: doc.ownerName })}</span>
              {!commentsEnabled && <span className="reader__meta">{t('sharingApp.readOnly')}</span>}
              {meta && <span className="reader__meta">{meta}</span>}
            </p>
          </div>
          <Link to="/" className="reader__back">{t('sharingApp.backToApp')}</Link>
        </div>
      </header>

      <main className="reader__layout">
        {pages.length > 1 && activePage && (
          <nav className="reader__chapterbar" aria-label={t('sharingApp.chapters')}>
            <button
              type="button"
              className="reader__chapter-step"
              onClick={() => previousPage && goToPage(previousPage.key)}
              disabled={!previousPage}
              aria-label={t('sharingApp.previous')}
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <label className="reader__chapter-picker">
              <span className="sr-only">{t('sharingApp.chapters')}</span>
              <select
                value={activePage.key}
                onChange={(event) => goToPage(event.target.value)}
                aria-label={t('sharingApp.chapters')}
              >
                {pages.map((page, index) => (
                  <option key={page.key} value={page.key}>{index + 1}. {page.title}</option>
                ))}
              </select>
              <ChevronDown className="reader__chapter-caret h-3.5 w-3.5" aria-hidden="true" />
            </label>
            <span className="reader__chapter-count">{pageIndex + 1}/{pages.length}</span>
            <button
              type="button"
              className="reader__chapter-step"
              onClick={() => nextPage && goToPage(nextPage.key)}
              disabled={!nextPage}
              aria-label={t('sharingApp.next')}
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </nav>
        )}

        <article className="reader__sheet">
          {activePage && (
            <>
              {activePage.pageId !== null && <h2 className="reader__child-title">{activePage.title}</h2>}
              <SharedBlocks
                pageId={activePage.pageId}
                contextTitle={activePage.pageId !== null ? activePage.title : undefined}
                blocks={activePage.blocks}
                comments={comments}
                active={selection}
                commentsEnabled={commentsEnabled}
                defaultAuthorName={defaultAuthorName}
                onSelect={selectBlock}
                onCloseBubble={closeBubble}
                onSend={handleSend}
                onResolve={handleResolve}
                onDelete={setDeleteTarget}
              />
              {orphans.length > 0 && (
                <details className="comments-orphans">
                  <summary className="comments-orphans__summary">{t('sharingApp.orphanComments')}</summary>
                  {orphans.map((comment) => (
                    <div key={comment.id} className="comment-item comment-item--resolved">
                      <p className="comment-item__author">{comment.authorName}</p>
                      <p className="comment-item__body">{comment.body}</p>
                    </div>
                  ))}
                </details>
              )}
              {pages.length > 1 && (
                <nav className="reader__pager" aria-label={t('sharingApp.chapterPager')}>
                  {previousPage ? (
                    <button type="button" className="reader__pager-step" onClick={() => goToPage(previousPage.key)}>
                      <span className="reader__pager-label">← {t('sharingApp.previous')}</span>
                      <span className="reader__pager-title">{previousPage.title}</span>
                    </button>
                  ) : <span />}
                  {nextPage ? (
                    <button type="button" className="reader__pager-step" onClick={() => goToPage(nextPage.key)}>
                      <span className="reader__pager-label">{t('sharingApp.next')} →</span>
                      <span className="reader__pager-title">{nextPage.title}</span>
                    </button>
                  ) : <span />}
                </nav>
              )}
            </>
          )}
        </article>
      </main>

      <ConfirmDialog
        isOpen={deleteTarget !== null}
        title={t('sharingApp.delete')}
        message={t('sharingApp.confirmDeleteComment')}
        confirmLabel={t('sharingApp.delete')}
        onConfirm={() => {
          if (deleteTarget) void removeComment(deleteTarget)
          setDeleteTarget(null)
        }}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  )
}
