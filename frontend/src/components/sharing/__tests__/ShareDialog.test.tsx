import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { ShareDialog } from '../ShareDialog'
import { sharingApi, type SharedLink } from '@/services/sharing'

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key, i18n: { language: 'es' } }),
}))

vi.mock('@/services/sharing', () => ({
  sharingApi: {
    getLink: vi.fn(),
    updateLink: vi.fn(),
    createLink: vi.fn(),
    revokeLink: vi.fn(),
  },
  sharedDocumentUrl: (token: string) => `https://archivum.test/shared/${token}`,
}))

vi.mock('@/stores/toast-store', () => ({
  useToastStore: () => ({ success: vi.fn(), error: vi.fn() }),
}))

const link: SharedLink = {
  id: 'l1',
  token: 'tok-abc',
  documentId: 'd1',
  includeChildren: false,
  allowComments: true,
  revokedAt: null,
  createdAt: '2026-11-25T18:33:00Z',
}

describe('ShareDialog', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: vi.fn().mockResolvedValue(undefined) },
    })
  })

  it('shows the public link and copies it', async () => {
    vi.mocked(sharingApi.getLink).mockResolvedValue(link)
    render(<ShareDialog documentId="d1" documentTitle="Historia" onClose={() => undefined} />)

    expect(await screen.findByText('https://archivum.test/shared/tok-abc')).toBeTruthy()
    fireEvent.click(screen.getByText('sharingApp.copy'))
    await waitFor(() => expect(navigator.clipboard.writeText).toHaveBeenCalledWith('https://archivum.test/shared/tok-abc'))
    expect(await screen.findByText('sharingApp.copied')).toBeTruthy()
  })

  it('saves option changes without rotating the link', async () => {
    vi.mocked(sharingApi.getLink).mockResolvedValue(link)
    vi.mocked(sharingApi.updateLink).mockResolvedValue({ ...link, allowComments: false })
    render(<ShareDialog documentId="d1" documentTitle="Historia" onClose={() => undefined} />)

    const toggle = await screen.findByRole('switch', { name: 'sharingApp.allowComments' })
    expect(toggle).toHaveAttribute('aria-checked', 'true')
    fireEvent.click(toggle)

    await waitFor(() => expect(sharingApi.updateLink).toHaveBeenCalledWith('d1', { allowComments: false }))
    expect(sharingApi.createLink).not.toHaveBeenCalled()
    await waitFor(() => expect(toggle).toHaveAttribute('aria-checked', 'false'))
  })

  it('creates the link when the document is not shared yet', async () => {
    vi.mocked(sharingApi.getLink).mockResolvedValue(null)
    vi.mocked(sharingApi.createLink).mockResolvedValue(link)
    render(<ShareDialog documentId="d1" documentTitle="Historia" onClose={() => undefined} />)

    fireEvent.click(await screen.findByText('sharingApp.create'))
    await waitFor(() =>
      expect(sharingApi.createLink).toHaveBeenCalledWith('d1', { includeChildren: false, allowComments: true }),
    )
    expect(await screen.findByText('https://archivum.test/shared/tok-abc')).toBeTruthy()
  })
})
