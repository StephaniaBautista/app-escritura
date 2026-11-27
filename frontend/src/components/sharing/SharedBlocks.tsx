import { useTranslation } from 'react-i18next'
import { MessageSquarePlus } from 'lucide-react'
import { ParagraphBubble } from './ParagraphBubble'
import type { BlockOutline, SharedComment } from '@/services/sharing'
import './shared-reader.css'

export interface BlockSelection {
  pageId: string | null
  blockIndex: number
}

interface SharedBlocksProps {
  pageId: string | null
  contextTitle?: string
  blocks: BlockOutline[]
  comments: SharedComment[]
  active: BlockSelection | null
  commentsEnabled: boolean
  defaultAuthorName?: string
  onSelect: (pageId: string | null, blockIndex: number) => void
  onCloseBubble: () => void
  onSend: (input: { pageId: string | null; blockIndex: number; body: string; authorName: string }) => Promise<void>
  onResolve: (commentId: string, resolved: boolean) => Promise<void>
  onDelete: (commentId: string) => void
}

function textClass(type: string): string {
  if (type === 'heading') return 'reader-block__text reader-block__text--heading'
  if (type === 'blockquote') return 'reader-block__text reader-block__text--quote'
  return 'reader-block__text'
}

function hasTextSelection() {
  return (window.getSelection()?.toString().trim().length ?? 0) > 0
}

export function SharedBlocks({
  pageId,
  contextTitle,
  blocks,
  comments,
  active,
  commentsEnabled,
  defaultAuthorName,
  onSelect,
  onCloseBubble,
  onSend,
  onResolve,
  onDelete,
}: SharedBlocksProps) {
  const { t } = useTranslation()

  return (
    <div>
      {blocks.map((block, index) => {
        const blockComments = commentsEnabled
          ? comments.filter(
              (comment) => !comment.orphan && comment.pageId === pageId && comment.effectiveBlockIndex === index,
            )
          : []
        const bubbleOpen = commentsEnabled && active?.pageId === pageId && active.blockIndex === index
        const className = [
          'reader-block',
          commentsEnabled ? 'reader-block--commentable' : '',
          blockComments.length > 0 ? 'reader-block--has-comments' : '',
          bubbleOpen ? 'reader-block--active' : '',
        ].filter(Boolean).join(' ')
        const paragraphNumber = index + 1
        const commentLabel = contextTitle
          ? t('sharingApp.commentParagraphIn', { n: paragraphNumber, title: contextTitle })
          : t('sharingApp.commentParagraph', { n: paragraphNumber })

        return (
          <div
            key={index}
            id={`shared-block-${pageId ?? 'root'}-${index}`}
            className={className}
            onClick={commentsEnabled ? () => {
              if (hasTextSelection()) return
              onSelect(pageId, index)
            } : undefined}
          >
            <p className={textClass(block.type)}>{block.text || '\u00a0'}</p>
            {commentsEnabled && (
              <button
                type="button"
                className="reader-block__comment"
                aria-label={commentLabel}
                aria-expanded={bubbleOpen}
                onClick={(event) => {
                  event.stopPropagation()
                  if (bubbleOpen) onCloseBubble()
                  else onSelect(pageId, index)
                }}
              >
                <MessageSquarePlus className="h-4 w-4" />
                {blockComments.length > 0 && <span className="reader-block__count">{blockComments.length}</span>}
              </button>
            )}
            {bubbleOpen && (
              <div onClick={(event) => event.stopPropagation()}>
                <ParagraphBubble
                  paragraphNumber={paragraphNumber}
                  quote={block.text.slice(0, 180)}
                  comments={blockComments}
                  defaultAuthorName={defaultAuthorName}
                  onSend={(body, authorName) => onSend({ pageId, blockIndex: index, body, authorName })}
                  onResolve={onResolve}
                  onDelete={onDelete}
                  onClose={onCloseBubble}
                />
              </div>
            )}
          </div>
        )
      })}
    </div>
  )
}
