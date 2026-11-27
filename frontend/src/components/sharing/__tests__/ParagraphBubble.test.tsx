import { describe, expect, it, vi, beforeEach } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { ParagraphBubble } from '../ParagraphBubble'
import type { SharedComment } from '@/services/sharing'

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key, i18n: { language: 'es' } }),
}))

const comment: SharedComment = {
  id: 'c1',
  pageId: 'child-1',
  blockIndex: 0,
  quote: 'Ada llega.',
  body: 'Mejorar el ritmo',
  authorName: 'Anónimo',
  resolved: false,
  createdAt: '2026-10-10T10:00:00Z',
  orphan: false,
  effectiveBlockIndex: 0,
  canManage: true,
  canDelete: true,
}

describe('ParagraphBubble', () => {
  const onSend = vi.fn().mockResolvedValue(undefined)
  const onResolve = vi.fn().mockResolvedValue(undefined)
  const onDelete = vi.fn()
  const onClose = vi.fn()

  const baseProps = {
    paragraphNumber: 3,
    quote: 'Ada llega al puerto.',
    comments: [],
    defaultAuthorName: '',
    onSend,
    onResolve,
    onDelete,
    onClose,
  }

  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('sends the comment with the pseudonym the reader writes', async () => {
    render(<ParagraphBubble {...baseProps} />)
    fireEvent.change(screen.getByPlaceholderText('sharingApp.authorPlaceholder'), { target: { value: 'Ivar' } })
    fireEvent.change(screen.getByPlaceholderText('sharingApp.commentPlaceholder'), { target: { value: '  Genial  ' } })
    fireEvent.click(screen.getByText('sharingApp.send'))
    await waitFor(() => expect(onSend).toHaveBeenCalledWith('Genial', 'Ivar'))
  })

  it('prefills the account name and lets the reader clear it to comment anonymously', async () => {
    render(<ParagraphBubble {...baseProps} defaultAuthorName="Test User" />)
    const name = screen.getByPlaceholderText('sharingApp.authorPlaceholder') as HTMLInputElement
    expect(name.value).toBe('Test User')
    fireEvent.change(name, { target: { value: '   ' } })
    fireEvent.change(screen.getByPlaceholderText('sharingApp.commentPlaceholder'), { target: { value: 'Hola' } })
    fireEvent.click(screen.getByText('sharingApp.send'))
    await waitFor(() => expect(onSend).toHaveBeenCalledWith('Hola', ''))
  })

  it('shows the thread of the paragraph and resolves or deletes', async () => {
    render(<ParagraphBubble {...baseProps} comments={[comment]} />)
    expect(screen.getByText('Mejorar el ritmo')).toBeTruthy()
    fireEvent.click(screen.getByText('sharingApp.resolve'))
    expect(onResolve).toHaveBeenCalledWith('c1', true)
    fireEvent.click(screen.getByText('sharingApp.delete'))
    expect(onDelete).toHaveBeenCalledWith('c1')
  })

  it('closes from its button', () => {
    render(<ParagraphBubble {...baseProps} />)
    fireEvent.click(screen.getByLabelText('sharingApp.closePanel'))
    expect(onClose).toHaveBeenCalled()
  })
})
