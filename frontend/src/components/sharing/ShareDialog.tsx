import { useEffect, useId, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Check, Copy, Link2, RefreshCw, ShieldOff, X } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { ConfirmDialog } from '@/components/ui/ConfirmDialog'
import { ErrorMessage } from '@/components/ui/ErrorMessage'
import { Switch } from '@/components/ui/Switch'
import { sharingApi, sharedDocumentUrl, type SharedLink } from '@/services/sharing'
import { useToastStore } from '@/stores/toast-store'
import './share-dialog.css'

interface ShareDialogProps {
  documentId: string
  documentTitle: string
  onClose: () => void
}

type ConfirmKind = 'rotate' | 'revoke'

export function ShareDialog({ documentId, documentTitle, onClose }: ShareDialogProps) {
  const { t, i18n } = useTranslation()
  const toast = useToastStore()
  const titleId = useId()
  const copyTimer = useRef<number | null>(null)
  const [link, setLink] = useState<SharedLink | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [includeChildren, setIncludeChildren] = useState(false)
  const [allowComments, setAllowComments] = useState(true)
  const [savingOptions, setSavingOptions] = useState(false)
  const [busy, setBusy] = useState(false)
  const [copied, setCopied] = useState(false)
  const [confirm, setConfirm] = useState<ConfirmKind | null>(null)

  useEffect(() => {
    let cancelled = false
    sharingApi.getLink(documentId)
      .then((existing) => {
        if (cancelled) return
        setLink(existing)
        setIncludeChildren(existing?.includeChildren ?? false)
        setAllowComments(existing?.allowComments ?? true)
      })
      .catch((err: unknown) => {
        if (!cancelled) setError(err instanceof Error ? err.message : String(err))
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [documentId])

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !busy) onClose()
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [busy, onClose])

  useEffect(() => () => {
    if (copyTimer.current !== null) window.clearTimeout(copyTimer.current)
  }, [])

  const applyOption = async (patch: { includeChildren?: boolean; allowComments?: boolean }) => {
    const previous = { includeChildren, allowComments }
    setIncludeChildren(patch.includeChildren ?? includeChildren)
    setAllowComments(patch.allowComments ?? allowComments)
    if (!link) return
    setSavingOptions(true)
    setError(null)
    try {
      setLink(await sharingApi.updateLink(documentId, patch))
    } catch (err: unknown) {
      setIncludeChildren(previous.includeChildren)
      setAllowComments(previous.allowComments)
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setSavingOptions(false)
    }
  }

  const createOrRotate = async () => {
    setError(null)
    setBusy(true)
    try {
      const created = await sharingApi.createLink(documentId, { includeChildren, allowComments })
      setLink(created)
      setIncludeChildren(created.includeChildren)
      setAllowComments(created.allowComments)
      if (confirm === 'rotate') toast.success(t('sharingApp.rotated'))
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setBusy(false)
      setConfirm(null)
    }
  }

  const revoke = async () => {
    setError(null)
    setBusy(true)
    try {
      await sharingApi.revokeLink(documentId)
      setLink(null)
      toast.success(t('sharingApp.revoked'))
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setBusy(false)
      setConfirm(null)
    }
  }

  const copy = async () => {
    if (!link) return
    try {
      await navigator.clipboard.writeText(sharedDocumentUrl(link.token))
      setCopied(true)
      toast.success(t('sharingApp.copied'))
      if (copyTimer.current !== null) window.clearTimeout(copyTimer.current)
      copyTimer.current = window.setTimeout(() => setCopied(false), 2200)
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : String(err))
    }
  }

  const url = link ? sharedDocumentUrl(link.token) : ''
  const createdAt = link
    ? new Date(link.createdAt).toLocaleDateString(i18n.language, { day: 'numeric', month: 'short', year: 'numeric' })
    : ''

  return (
    <>
      <div
        className="share-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        onMouseDown={(event) => {
          if (event.target === event.currentTarget && !busy) onClose()
        }}
      >
        <div className="share-card">
          <header className="share-card__head">
            <div>
              <p className="share-card__eyebrow">{t('sharingApp.share')}</p>
              <h2 id={titleId} className="share-card__title">{t('sharingApp.title')}</h2>
              <p className="share-card__subtitle">{t('sharingApp.description', { title: documentTitle })}</p>
            </div>
            <button
              type="button"
              className="share-card__close"
              onClick={onClose}
              aria-label={t('common.close')}
              disabled={busy}
            >
              <X className="h-4 w-4" />
            </button>
          </header>

          {error && (
            <div className="share-card__error">
              <ErrorMessage message={error} />
            </div>
          )}

          {loading ? (
            <p className="share-loading">{t('common.loading')}</p>
          ) : link ? (
            <section className="share-section">
              <h3 className="share-section__title">{t('sharingApp.linkLabel')}</h3>
              <div className="share-link">
                <Link2 className="share-link__icon h-3.5 w-3.5" />
                <span className="share-link__url" title={url}>{url}</span>
                <button
                  type="button"
                  className={`share-link__copy${copied ? ' is-copied' : ''}`}
                  onClick={copy}
                >
                  {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                  {copied ? t('sharingApp.copied') : t('sharingApp.copy')}
                </button>
              </div>
              <p className="share-status">
                <span className="share-status__dot" />
                {t('sharingApp.linkActive')} · {t('sharingApp.createdOn', { date: createdAt })}
              </p>
            </section>
          ) : (
            <div className="share-empty">
              <span className="share-empty__icon"><Link2 className="h-4 w-4" /></span>
              <p className="share-empty__title">{t('sharingApp.noLinkTitle')}</p>
              <p className="share-empty__body">{t('sharingApp.noLink')}</p>
              <Button className="share-empty__action" size="sm" onClick={createOrRotate} disabled={busy}>
                <Link2 className="h-4 w-4" />
                {t('sharingApp.create')}
              </Button>
            </div>
          )}

          {!loading && (
            <section className="share-section">
              <h3 className="share-section__title">{t('sharingApp.optionsTitle')}</h3>
              <div className="share-options">
                <div className="share-option">
                  <div className="share-option__copy">
                    <p className="share-option__label">{t('sharingApp.includeChildren')}</p>
                    <p className="share-option__hint">{t('sharingApp.includeChildrenHint')}</p>
                  </div>
                  <Switch
                    checked={includeChildren}
                    disabled={savingOptions || busy}
                    state={savingOptions ? 'loading' : 'default'}
                    label={t('sharingApp.includeChildren')}
                    onToggle={() => void applyOption({ includeChildren: !includeChildren })}
                  />
                </div>
                <div className="share-option">
                  <div className="share-option__copy">
                    <p className="share-option__label">{t('sharingApp.allowComments')}</p>
                    <p className="share-option__hint">{t('sharingApp.allowCommentsHint')}</p>
                  </div>
                  <Switch
                    checked={allowComments}
                    disabled={savingOptions || busy}
                    state={savingOptions ? 'loading' : 'default'}
                    label={t('sharingApp.allowComments')}
                    onToggle={() => void applyOption({ allowComments: !allowComments })}
                  />
                </div>
              </div>
            </section>
          )}

          {link && (
            <section className="share-access">
              <h3 className="share-section__title">{t('sharingApp.accessTitle')}</h3>
              <p className="share-access__hint">{t('sharingApp.accessHint')}</p>
              <div className="share-access__actions">
                <Button variant="outline" size="sm" onClick={() => setConfirm('rotate')} disabled={busy}>
                  <RefreshCw className="h-3.5 w-3.5" />
                  {t('sharingApp.rotate')}
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  className="share-access__danger"
                  onClick={() => setConfirm('revoke')}
                  disabled={busy}
                >
                  <ShieldOff className="h-3.5 w-3.5" />
                  {t('sharingApp.revoke')}
                </Button>
              </div>
            </section>
          )}
        </div>
      </div>

      <ConfirmDialog
        isOpen={confirm === 'rotate'}
        title={t('sharingApp.replaceLink')}
        message={t('sharingApp.confirmRotate')}
        confirmLabel={t('sharingApp.rotate')}
        loading={busy}
        onConfirm={() => void createOrRotate()}
        onCancel={() => setConfirm(null)}
      />

      <ConfirmDialog
        isOpen={confirm === 'revoke'}
        title={t('sharingApp.revoke')}
        message={t('sharingApp.confirmRevoke')}
        confirmLabel={t('sharingApp.revoke')}
        loading={busy}
        onConfirm={() => void revoke()}
        onCancel={() => setConfirm(null)}
      />
    </>
  )
}
