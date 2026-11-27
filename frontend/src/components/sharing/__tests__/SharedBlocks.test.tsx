import { describe, expect, it, vi, beforeEach } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { SharedBlocks } from '../SharedBlocks'
import type { BlockOutline, SharedComment } from '@/services/sharing'

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string, options?: { n?: number }) => (options?.n ? `${key}:${options.n}` : key), i18n: { language: 'es' } }),
}))

const blocks: BlockOutline[] = [
  { type: 'paragraph', text: 'Ada llega al puerto.' },
  { type: 'paragraph', text: 'El barco zarpa.' },
]

function makeComment(overrides: Partial<SharedComment> = {}): SharedComment {
  return {
    id: 'c1',
    pageId: null,
    blockIndex: 0,
    quote: '',
    body: 'Comentario',
    authorName: 'Anónimo',
    resolved: false,
    createdAt: '2026-10-10T10:00:00Z',
    orphan: false,
    effectiveBlockIndex: 1,
    canManage: false,
    canDelete: false,
    ...overrides,
  }
}

describe('SharedBlocks', () => {
  const onSelect = vi.fn()
  const onCloseBubble = vi.fn()
  const onSend = vi.fn().mockResolvedValue(undefined)
  const onResolve = vi.fn().mockResolvedValue(undefined)
  const onDelete = vi.fn()

  const baseProps = {
    pageId: 'child-1',
    blocks,
    comments: [],
    active: null,
    commentsEnabled: true,
    defaultAuthorName: '',
    onSelect,
    onCloseBubble,
    onSend,
    onResolve,
    onDelete,
  }

  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('hides every comment affordance when comments are disabled', () => {
    render(<SharedBlocks {...baseProps} comments={[makeComment({ pageId: 'child-1' })]} commentsEnabled={false} />)
    expect(screen.queryByLabelText('sharingApp.commentParagraph:2')).toBeNull()
    expect(screen.queryByText('1')).toBeNull()
  })

  it('counts only the comments of its page and paragraph', () => {
    render(<SharedBlocks {...baseProps} comments={[
      makeComment({ id: 'c1', pageId: 'child-1' }),
      makeComment({ id: 'c2', pageId: null }),
    ]} />)
    expect(screen.getAllByLabelText(/sharingApp\.commentParagraph/)).toHaveLength(2)
    expect(screen.getByText('1')).toBeTruthy()
  })

  it('names the page in the comment action when it has a title', () => {
    render(<SharedBlocks {...baseProps} contextTitle="Escena" />)
    expect(screen.getByLabelText('sharingApp.commentParagraphIn:1')).toBeTruthy()
  })

  it('opens the bubble for the selected paragraph and sends its page and block', async () => {
    render(<SharedBlocks {...baseProps} active={{ pageId: 'child-1', blockIndex: 1 }} comments={[makeComment({ pageId: 'child-1' })]} />)
    expect(screen.getByRole('dialog')).toBeTruthy()
    expect(screen.getByText('sharingApp.commentsForParagraph:2')).toBeTruthy()
    fireEvent.change(screen.getByPlaceholderText('sharingApp.commentPlaceholder'), { target: { value: 'Bien' } })
    fireEvent.click(screen.getByText('sharingApp.send'))
    await waitFor(() => expect(onSend).toHaveBeenCalledWith({ pageId: 'child-1', blockIndex: 1, body: 'Bien', authorName: '' }))
    fireEvent.click(screen.getByLabelText('sharingApp.commentParagraph:1'))
    expect(onSelect).toHaveBeenCalledWith('child-1', 0)
  })
})
