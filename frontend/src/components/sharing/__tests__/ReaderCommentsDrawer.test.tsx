import { describe, expect, it, vi, beforeEach } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { ReaderCommentsDrawer } from '../ReaderCommentsDrawer'
import type { SharedInboxItem } from '@/services/sharing'

const navigate = vi.fn()

vi.mock('react-router', () => ({ useNavigate: () => navigate }))

vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, options?: { n?: number; total?: number }) => {
      if (options?.n) return `${key}:${options.n}`
      if (typeof options?.total === 'number') return `${key}:${options.total}`
      return key
    },
    i18n: { language: 'es' },
  }),
}))

const inbox = vi.hoisted(() => ({
  comments: [] as SharedInboxItem[],
  loading: false,
  error: null as string | null,
  loadedAt: null as string | null,
  panelDocumentId: 'page1' as string | null,
  panelDocumentTitle: 'Capítulo 1' as string | null,
  panelParentTitle: 'Historia' as string | null,
  load: vi.fn(),
  markSeen: vi.fn(),
  setResolved: vi.fn(),
  openPanel: vi.fn(),
  closePanel: vi.fn(),
}))

vi.mock('@/stores/shared-inbox-store', () => ({
  useSharedInboxStore: (selector: (state: typeof inbox) => unknown) => selector(inbox),
}))

function comment(overrides: Partial<SharedInboxItem> = {}): SharedInboxItem {
  return {
    id: 'c1', token: 'tok', documentId: 'd1', documentTitle: 'Historia', projectId: 'p1',
    pageId: 'page1', pageTitle: 'Capítulo 1', blockIndex: 0, effectiveBlockIndex: 0,
    quote: 'Ada llega.', body: 'Mejorar el ritmo', authorName: 'Lectora',
    resolved: false, orphan: false, createdAt: '2026-11-25T12:00:00.000Z',
    ...overrides,
  }
}

describe('ReaderCommentsDrawer', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    inbox.comments = [comment(), comment({ id: 'c2', body: 'Otro', resolved: true })]
    inbox.loading = false
    inbox.error = null
    inbox.panelDocumentId = 'page1'
    inbox.panelDocumentTitle = 'Capítulo 1'
    inbox.panelParentTitle = 'Historia'
  })

  it('carga y marca visto al abrir con un documento', async () => {
    render(<ReaderCommentsDrawer />)
    await waitFor(() => expect(inbox.load).toHaveBeenCalled())
    expect(inbox.markSeen).toHaveBeenCalled()
  })

  it('no carga nada si no hay documento en foco', () => {
    inbox.panelDocumentId = null
    render(<ReaderCommentsDrawer />)
    expect(inbox.load).not.toHaveBeenCalled()
    expect(screen.getByTestId('reader-comments-drawer')).toHaveAttribute('aria-hidden', 'true')
  })

  it('muestra el capítulo y el documento en la cabecera', () => {
    render(<ReaderCommentsDrawer />)
    expect(screen.getByText('Capítulo 1 · sharingApp.inboxIn Historia')).toBeTruthy()
  })

  it('solo lista los comentarios del documento abierto', () => {
    inbox.comments = [
      comment(),
      comment({ id: 'c2', body: 'De otro capítulo', pageId: 'page2', pageTitle: 'Capítulo 2' }),
    ]
    render(<ReaderCommentsDrawer />)
    expect(screen.getByText('Mejorar el ritmo')).toBeTruthy()
    expect(screen.queryByText('De otro capítulo')).toBeNull()
  })

  it('oculta los resueltos y los muestra a demanda', () => {
    render(<ReaderCommentsDrawer />)
    expect(screen.getByText('Mejorar el ritmo')).toBeTruthy()
    expect(screen.queryByText('Otro')).toBeNull()
    fireEvent.click(screen.getByLabelText('sharingApp.inboxShowResolved'))
    expect(screen.getByText('Otro')).toBeTruthy()
  })

  it('resuelve un comentario y salta al párrafo', () => {
    render(<ReaderCommentsDrawer />)
    fireEvent.click(screen.getByText('sharingApp.resolve'))
    expect(inbox.setResolved).toHaveBeenCalledWith('tok', 'c1', true)
    fireEvent.click(screen.getByText('sharingApp.inboxGoToParagraph'))
    expect(navigate).toHaveBeenCalledWith(expect.stringMatching(/^\/app\/editor\/p1\/page1\?commentBlock=0&commentId=c1&commentAt=\d+$/))
    expect(inbox.closePanel).toHaveBeenCalled()
  })

  it('muestra el estado vacío del documento sin comentarios', () => {
    inbox.comments = []
    render(<ReaderCommentsDrawer />)
    expect(screen.getByText('sharingApp.inboxScopedEmptyTitle')).toBeTruthy()
    expect(screen.getByText('sharingApp.inboxScopedEmptyBody')).toBeTruthy()
  })

  it('avisa cuando todo está resuelto', () => {
    inbox.comments = [comment({ id: 'c2', body: 'Otro', resolved: true })]
    render(<ReaderCommentsDrawer />)
    expect(screen.getByText('sharingApp.inboxAllResolved')).toBeTruthy()
  })
})
