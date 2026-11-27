import { useEffect, useRef, useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { MessageSquarePlus, Send, X } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { ErrorMessage } from '@/components/ui/ErrorMessage'
import { CommentCard } from './CommentCard'
import type { SharedComment } from '@/services/sharing'
import './shared-comments.css'

interface ParagraphBubbleProps {
  paragraphNumber: number
  quote: string
  comments: SharedComment[]
  defaultAuthorName?: string
  onSend: (body: string, authorName: string) => Promise<void>
  onResolve: (commentId: string, resolved: boolean) => Promise<void>
  onDelete: (commentId: string) => void
  onClose: () => void
}

export function ParagraphBubble({
  paragraphNumber,
  quote,
  comments,
  defaultAuthorName = '',
  onSend,
  onResolve,
  onDelete,
  onClose,
}: ParagraphBubbleProps) {
  const { t } = useTranslation()
  const [body, setBody] = useState('')
  const [authorName, setAuthorName] = useState(defaultAuthorName)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const textareaRef = useRef<HTMLTextAreaElement>(null)

  useEffect(() => {
    textareaRef.current?.focus()
  }, [])

  useEffect(() => {
    const onKey = (event: globalThis.KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    const text = body.trim()
    if (!text || busy) return
    setBusy(true)
    setError(null)
    try {
      await onSend(text, authorName.trim())
      setBody('')
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : t('sharingApp.commentFailed'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div
      className="reader-bubble"
      role="dialog"
      aria-label={t('sharingApp.commentsForParagraph', { n: paragraphNumber })}
    >
      <header className="reader-bubble__head">
        <span className="reader-bubble__title">
          <MessageSquarePlus className="h-3.5 w-3.5" />
          {t('sharingApp.commentsForParagraph', { n: paragraphNumber })}
        </span>
        <button type="button" className="reader-bubble__close" onClick={onClose} aria-label={t('sharingApp.closePanel')}>
          <X className="h-3.5 w-3.5" />
        </button>
      </header>

      {quote && <p className="reader-bubble__quote">«{quote}»</p>}

      <div className="reader-bubble__thread">
        {comments.length === 0 ? (
          <p className="reader-bubble__empty">{t('sharingApp.noParagraphComments')}</p>
        ) : (
          comments.map((comment) => (
            <CommentCard
              key={comment.id}
              comment={comment}
              onResolve={(id, resolved) => void onResolve(id, resolved)}
              onDelete={onDelete}
            />
          ))
        )}
      </div>

      <form className="reader-bubble__composer" onSubmit={(event) => void submit(event)}>
        <ErrorMessage message={error} />
        <input
          value={authorName}
          onChange={(event) => setAuthorName(event.target.value)}
          placeholder={t('sharingApp.authorPlaceholder')}
          maxLength={40}
          className="reader-bubble__field"
          aria-label={t('sharingApp.authorPlaceholder')}
        />
        <textarea
          ref={textareaRef}
          value={body}
          onChange={(event) => setBody(event.target.value)}
          placeholder={t('sharingApp.commentPlaceholder')}
          rows={2}
          maxLength={2000}
          className="reader-bubble__field reader-bubble__field--body"
          aria-label={t('sharingApp.commentPlaceholder')}
        />
        <div className="reader-bubble__foot">
          <Button type="submit" size="sm" disabled={!body.trim() || busy}>
            <Send className="h-3.5 w-3.5" />
            {busy ? t('sharingApp.sending') : t('sharingApp.send')}
          </Button>
        </div>
      </form>
    </div>
  )
}
