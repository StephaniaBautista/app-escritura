import type { SharedInboxItem } from '@/services/sharing'

export function commentsForDocument(comments: SharedInboxItem[], documentId: string): SharedInboxItem[] {
  return comments.filter((comment) => (
    comment.pageId === documentId || (comment.pageId === null && comment.documentId === documentId)
  ))
}

export function unresolvedCount(comments: SharedInboxItem[]): number {
  return comments.filter((comment) => !comment.resolved).length
}

export function commentEditorPath(comment: SharedInboxItem, nonce: string = String(Date.now())): string {
  const base = `/app/editor/${comment.projectId}/${comment.pageId ?? comment.documentId}`
  if (comment.pageId === null || comment.orphan || comment.effectiveBlockIndex === null) return base
  const params = new URLSearchParams({
    commentBlock: String(comment.effectiveBlockIndex),
    commentId: comment.id,
    commentAt: nonce,
  })
  return `${base}?${params.toString()}`
}
