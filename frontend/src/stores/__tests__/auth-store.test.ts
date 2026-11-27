import { beforeEach, describe, expect, it, vi } from 'vitest'
import { useAuthStore } from '../auth-store'

const initialState = {
  user: null,
  permissions: [],
  isAuthenticated: false,
  isLoading: false,
  isInitialized: false,
  error: null,
}

const me = {
  user: { id: 'u1', email: 'a@b.c', name: 'Ivar', role: 'user' },
  permissions: ['documents:read'],
}

function jsonResponse(body: unknown, ok = true, status = 200) {
  return {
    ok,
    status,
    json: async () => body,
    text: async () => JSON.stringify(body),
  }
}

describe('auth-store', () => {
  const fetchMock = vi.fn()

  beforeEach(() => {
    vi.clearAllMocks()
    vi.stubGlobal('fetch', fetchMock)
    useAuthStore.setState(initialState)
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
  })

  it('inicia sesión y carga el usuario y sus permisos', async () => {
    fetchMock
      .mockResolvedValueOnce(jsonResponse({}))
      .mockResolvedValueOnce(jsonResponse(me))

    await useAuthStore.getState().login('a@b.c', 'secreta', true)

    const state = useAuthStore.getState()
    expect(state.isAuthenticated).toBe(true)
    expect(state.user?.email).toBe('a@b.c')
    expect(state.permissions).toEqual(['documents:read'])
    expect(fetchMock).toHaveBeenCalledWith('/api/auth/sign-in/email', expect.objectContaining({ method: 'POST' }))
  })

  it('expone el mensaje JSON del backend cuando el login falla', async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse({ message: 'Credenciales inválidas' }, false, 401))

    await expect(useAuthStore.getState().login('a@b.c', 'mala')).rejects.toThrow('Credenciales inválidas')
    expect(useAuthStore.getState().error).toBe('Credenciales inválidas')
    expect(useAuthStore.getState().isLoading).toBe(false)
  })

  it('usa el texto plano del backend cuando el error no es JSON', async () => {
    fetchMock.mockResolvedValueOnce({
      ok: false,
      status: 500,
      text: async () => 'caído',
    })

    await expect(useAuthStore.getState().login('a@b.c', 'x')).rejects.toThrow('caído')
    expect(useAuthStore.getState().error).toBe('caído')
  })

  it('registra la cuenta y la deja autenticada', async () => {
    fetchMock
      .mockResolvedValueOnce(jsonResponse({}))
      .mockResolvedValueOnce(jsonResponse(me))

    await useAuthStore.getState().register('a@b.c', 'secreta', 'Ivar')

    expect(useAuthStore.getState().user?.name).toBe('Ivar')
    expect(useAuthStore.getState().isAuthenticated).toBe(true)
  })

  it('limpia la sesión aunque falle el sign-out', async () => {
    useAuthStore.setState({ ...initialState, user: me.user, isAuthenticated: true })
    fetchMock.mockRejectedValueOnce(new Error('sin red'))

    await useAuthStore.getState().logout()

    expect(useAuthStore.getState().user).toBeNull()
    expect(useAuthStore.getState().isAuthenticated).toBe(false)
  })

  it('checkSession marca inicializado y autenticado cuando /api/me responde', async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(me))

    await useAuthStore.getState().checkSession()

    expect(useAuthStore.getState().isInitialized).toBe(true)
    expect(useAuthStore.getState().isAuthenticated).toBe(true)
    expect(useAuthStore.getState().permissions).toEqual(['documents:read'])
  })

  it('checkSession deja la sesión cerrada cuando /api/me falla', async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse({}, false, 401))

    await useAuthStore.getState().checkSession()

    expect(useAuthStore.getState().isInitialized).toBe(true)
    expect(useAuthStore.getState().isAuthenticated).toBe(false)
    expect(useAuthStore.getState().user).toBeNull()
  })

  it('clearError limpia el mensaje sin tocar la sesión', () => {
    useAuthStore.setState({ ...initialState, error: 'algo' })
    useAuthStore.getState().clearError()
    expect(useAuthStore.getState().error).toBeNull()
  })
})
