import { useTranslation } from 'react-i18next'
import { Check, RotateCcw, Trash2 } from 'lucide-react'
import type { SharedComment } from '@/services/sharing'

interface CommentCardProps {
  comment: SharedComment
  onResolve: (commentId: string, resolved: boolean) => void
  onDelete: (commentId: string) => void
  onJump?: (blockIndex: number) => void
}

export function CommentCard({ comment, onResolve, onDelete, onJump }: CommentCardProps) {
  const { t, i18n } = useTranslation()
  const initial = comment.authorName.trim().charAt(0) || '?'
  const date = new Date(comment.createdAt).toLocaleDateString(i18n.language, { day: 'numeric', month: 'short' })
  const anchor = comment.orphan ? null : comment.effectiveBlockIndex

  return (
    <article className={`comment-item${comment.resolved ? ' comment-item--resolved' : ''}`}>
      <div className="comment-item__head">
        <span className="comment-item__avatar" aria-hidden="true">{initial}</span>
        <span className="comment-item__author">{comment.authorName}</span>
        <time className="comment-item__time" dateTime={comment.createdAt}>{date}</time>
      </div>
      <p className="comment-item__body">{comment.body}</p>
      {comment.quote && (
        anchor !== null && onJump ? (
          <button
            type="button"
            className="comment-item__quote"
            onClick={() => onJump(anchor)}
            title={t('sharingApp.goToParagraph', { n: anchor + 1 })}
          >
            «{comment.quote}»
          </button>
        ) : (
          <p className="comment-item__quote">«{comment.quote}»</p>
        )
      )}
      <div className="comment-item__actions">
        {comment.canManage && (
          <button type="button" className="comment-item__action" onClick={() => onResolve(comment.id, !comment.resolved)}>
            {comment.resolved ? <RotateCcw className="h-3 w-3" /> : <Check className="h-3 w-3" />}
            {comment.resolved ? t('sharingApp.unresolve') : t('sharingApp.resolve')}
          </button>
        )}
        {comment.canDelete && (
          <button type="button" className="comment-item__action" onClick={() => onDelete(comment.id)}>
            <Trash2 className="h-3 w-3" />
            {t('sharingApp.delete')}
          </button>
        )}
        {comment.resolved && <span className="comment-item__resolved">{t('sharingApp.resolved')}</span>}
      </div>
    </article>
  )
}
