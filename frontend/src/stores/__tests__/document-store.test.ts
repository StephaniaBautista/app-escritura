import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { useDocumentStore } from '../document-store'

const { projectsApiMock, documentsApiMock, notesApiMock, versionsApiMock, branchStoreMock, toastMock, activityMock } = vi.hoisted(() => ({
  projectsApiMock: {
    list: vi.fn(),
    getById: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    updateStoryMeta: vi.fn(),
    delete: vi.fn(),
  },
  documentsApiMock: {
    getTree: vi.fn(),
    getById: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    delete: vi.fn(),
    duplicate: vi.fn(),
    reorder: vi.fn(),
  },
  notesApiMock: {
    list: vi.fn(),
    listByProject: vi.fn(),
    create: vi.fn(),
    createForProject: vi.fn(),
    update: vi.fn(),
    delete: vi.fn(),
  },
  versionsApiMock: {
    list: vi.fn(),
    create: vi.fn(),
    get: vi.fn(),
    restore: vi.fn(),
    delete: vi.fn(),
  },
  branchStoreMock: { getState: vi.fn() },
  toastMock: { success: vi.fn(), error: vi.fn() },
  activityMock: { removeByDocument: vi.fn(), removeByFolder: vi.fn() },
}))

vi.mock('@/services/documents', () => ({
  projectsApi: projectsApiMock,
  documentsApi: documentsApiMock,
  notesApi: notesApiMock,
  versionsApi: versionsApiMock,
}))

vi.mock('@/stores/toast-store', () => ({
  useToastStore: { getState: () => toastMock },
}))

vi.mock('@/stores/activity-store', () => ({
  useActivityStore: { getState: () => activityMock },
}))

vi.mock('@/stores/branch-store', () => ({
  useBranchStore: branchStoreMock,
}))

const initialState = {
  projects: [],
  currentProject: null,
  documentTree: [],
  currentDocument: null,
  isLoading: false,
  error: null,
  notes: [],
  projectNotes: [],
  versions: [],
}

const pageResponse = {
  id: 'folder-1',
  name: 'Mi novela',
  description: null,
  storyMeta: {},
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
  tree: [
    { id: 'doc-1', title: 'Capítulo 1', type: 'document', parentId: null, order: 0, updatedAt: '2026-01-01T00:00:00.000Z' },
  ],
}

describe('document-store: selectProject', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    useDocumentStore.setState(initialState)
  })

  afterEach(() => {
    useDocumentStore.setState(initialState)
  })

  it('hace UNA sola llamada API (endpoint combinado) y setea proyecto + tree', async () => {
    projectsApiMock.getById.mockResolvedValue(pageResponse)

    await useDocumentStore.getState().selectProject('folder-1')

    expect(projectsApiMock.getById).toHaveBeenCalledTimes(1)
    expect(projectsApiMock.getById).toHaveBeenCalledWith('folder-1')
    expect(documentsApiMock.getTree).not.toHaveBeenCalled()

    const state = useDocumentStore.getState()
    expect(state.currentProject?.name).toBe('Mi novela')
    expect(state.documentTree).toHaveLength(1)
    expect(state.documentTree[0].title).toBe('Capítulo 1')
    expect(state.isLoading).toBe(false)
    expect(state.error).toBeNull()
  })

  it('muestra currentProject del cache al instante si ya está en projects', async () => {
    const cachedProject = { ...pageResponse, tree: undefined }
    useDocumentStore.setState({ ...initialState, projects: [cachedProject] })

    let resolvePage!: (value: unknown) => void
    projectsApiMock.getById.mockReturnValue(new Promise((resolve) => { resolvePage = resolve }))

    const promise = useDocumentStore.getState().selectProject('folder-1')

    expect(useDocumentStore.getState().currentProject?.name).toBe('Mi novela')
    expect(useDocumentStore.getState().documentTree).toEqual([])

    resolvePage(pageResponse)
    await promise

    const state = useDocumentStore.getState()
    expect(state.documentTree).toHaveLength(1)
    expect(state.isLoading).toBe(false)
  })

  it('limpia el tree anterior mientras carga una carpeta distinta', async () => {
    useDocumentStore.setState({ ...initialState, documentTree: [{ id: 'old', title: 'Anterior', type: 'document', parentId: null, order: 0, updatedAt: 'x' }] })
    projectsApiMock.getById.mockResolvedValue(pageResponse)

    await useDocumentStore.getState().selectProject('folder-1')

    expect(useDocumentStore.getState().documentTree).toHaveLength(1)
    expect(useDocumentStore.getState().documentTree[0].id).toBe('doc-1')
  })

  it('setea error y termina el loading cuando la API falla', async () => {
    projectsApiMock.getById.mockRejectedValue(new Error('No autenticado'))

    await useDocumentStore.getState().selectProject('folder-1')

    const state = useDocumentStore.getState()
    expect(state.error).toBe('No autenticado')
    expect(state.isLoading).toBe(false)
  })

  it('no vacía el tree si se recarga el mismo proyecto (remount del editor)', async () => {
    const tree = [{ id: 'doc-1', title: 'Capítulo 1', type: 'document' as const, parentId: null, order: 0, updatedAt: '2026-01-01T00:00:00.000Z' }]
    useDocumentStore.setState({
      ...initialState,
      currentProject: { ...pageResponse, tree },
      documentTree: tree,
    })
    projectsApiMock.getById.mockResolvedValue({ ...pageResponse, tree })

    await useDocumentStore.getState().selectProject('folder-1')

    expect(useDocumentStore.getState().documentTree).toEqual(tree)
  })
})

describe('document-store: loadDocument con respuestas en carrera', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    useDocumentStore.setState(initialState)
  })

  afterEach(() => {
    useDocumentStore.setState(initialState)
  })

  it('ignora una respuesta obsoleta si llegó después de cargar otro documento', async () => {
    const container = { id: 'doc-1', title: 'Novela', type: 'document', content: {}, projectId: 'p1', parentId: null, order: 0, folderId: null, userId: 'u1', createdAt: '', updatedAt: '' }
    const tab = { ...container, id: 'tab-1', title: 'Pestaña 1', type: 'chapter', parentId: 'doc-1' }

    let resolveContainer!: (value: unknown) => void
    documentsApiMock.getById.mockImplementation((id: string) => {
      if (id === 'doc-1') {
        return new Promise((resolve) => { resolveContainer = resolve })
      }
      return Promise.resolve(tab)
    })

    const first = useDocumentStore.getState().loadDocument('doc-1')
    const second = useDocumentStore.getState().loadDocument('tab-1')
    await second
    resolveContainer(container)
    await first

    expect(useDocumentStore.getState().currentDocument?.id).toBe('tab-1')
    expect(useDocumentStore.getState().isLoading).toBe(false)
  })

  it('limpia currentDocument si load falla', async () => {
    useDocumentStore.setState({
      currentDocument: { id: 'old', title: 'Viejo', type: 'chapter', content: {}, projectId: 'p1', parentId: null, order: 0, folderId: null, userId: 'u1', createdAt: '', updatedAt: '' },
    })
    documentsApiMock.getById.mockRejectedValue(new Error('404'))

    await useDocumentStore.getState().loadDocument('tab-1')

    expect(useDocumentStore.getState().currentDocument).toBeNull()
    expect(useDocumentStore.getState().isLoading).toBe(false)
    expect(useDocumentStore.getState().error).toBe('404')
  })
})

describe('document-store: versiones con rama activa', () => {
  const activeBranch = {
    id: 'b-main',
    documentId: 'doc-1',
    name: 'main',
    sourceVersionId: null,
    userId: 'user-1',
    createdAt: '2026-01-01T00:00:00.000Z',
    isMain: true,
  }

  beforeEach(() => {
    vi.clearAllMocks()
    useDocumentStore.setState(initialState)
    branchStoreMock.getState.mockReturnValue({ activeBranch: null })
    versionsApiMock.list.mockResolvedValue([])
  })

  afterEach(() => {
    useDocumentStore.setState(initialState)
  })

  it('loadVersions pasa branchId cuando la rama activa pertenece al documento', async () => {
    branchStoreMock.getState.mockReturnValue({ activeBranch })

    await useDocumentStore.getState().loadVersions('doc-1')

    expect(versionsApiMock.list).toHaveBeenCalledWith('doc-1', 'b-main')
  })

  it('loadVersions no pasa branchId si la rama activa es de otro documento', async () => {
    branchStoreMock.getState.mockReturnValue({ activeBranch: { ...activeBranch, id: 'b-other', documentId: 'doc-2' } })

    await useDocumentStore.getState().loadVersions('doc-1')

    expect(versionsApiMock.list).toHaveBeenCalledWith('doc-1', undefined)
  })

  it('createVersion crea en la rama activa y recarga las versiones', async () => {
    branchStoreMock.getState.mockReturnValue({ activeBranch })
    versionsApiMock.create.mockResolvedValue({ id: 'ver-1' })

    await useDocumentStore.getState().createVersion('doc-1')

    expect(versionsApiMock.create).toHaveBeenCalledWith('doc-1', 'b-main')
    expect(versionsApiMock.list).toHaveBeenCalled()
  })
})

describe('document-store: storyMeta del proyecto', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    useDocumentStore.setState(initialState)
  })

  afterEach(() => {
    useDocumentStore.setState(initialState)
  })

  it('updateStoryMeta guarda la metadata del wizard en el proyecto', async () => {
    const meta = { rating: 'mature', isFanfic: true, fandom: 'HP' }
    useDocumentStore.setState({
      projects: [{ id: 'folder-1', name: 'Mi novela', description: null, storyMeta: {}, createdAt: 'x', updatedAt: 'x' }],
    })
    projectsApiMock.updateStoryMeta.mockResolvedValue({ id: 'folder-1', name: 'Mi novela', description: null, storyMeta: meta, createdAt: 'x', updatedAt: 'x' })

    await useDocumentStore.getState().updateStoryMeta('folder-1', meta)

    expect(projectsApiMock.updateStoryMeta).toHaveBeenCalledWith('folder-1', meta)
    expect(useDocumentStore.getState().projects[0].storyMeta).toEqual(meta)
  })

  it('updateStoryMeta actualiza currentProject si es el proyecto abierto', async () => {
    const meta = { tags: ['slow burn'] }
    useDocumentStore.setState({
      projects: [{ id: 'folder-1', name: 'Mi novela', description: null, storyMeta: {}, createdAt: 'x', updatedAt: 'x' }],
      currentProject: { id: 'folder-1', name: 'Mi novela', description: null, storyMeta: {}, createdAt: 'x', updatedAt: 'x' },
    })
    projectsApiMock.updateStoryMeta.mockResolvedValue({ id: 'folder-1', name: 'Mi novela', description: null, storyMeta: meta, createdAt: 'x', updatedAt: 'x' })

    await useDocumentStore.getState().updateStoryMeta('folder-1', meta)

    expect(useDocumentStore.getState().currentProject?.storyMeta).toEqual(meta)
  })
})

const project = {
  id: 'folder-1',
  name: 'Mi novela',
  description: null,
  storyMeta: {},
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
}

const node = {
  id: 'doc-1',
  title: 'Capítulo 1',
  type: 'document' as const,
  parentId: null,
  order: 0,
  updatedAt: '2026-01-01T00:00:00.000Z',
}

const documentFixture = {
  ...node,
  content: { type: 'doc', content: [] },
  projectId: 'folder-1',
  folderId: null,
  userId: 'u1',
  createdAt: '2026-01-01T00:00:00.000Z',
}

const noteFixture = {
  id: 'n1',
  title: 'Nota',
  content: '',
  documentId: 'doc-1',
  projectId: null,
  isHidden: false,
  userId: 'u1',
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
}

const versionFixture = {
  id: 'v1',
  documentId: 'doc-1',
  branchId: null,
  title: 'Capítulo 1',
  content: { type: 'doc', content: [] },
  version: 1,
  userId: 'u1',
  createdAt: '2026-01-01T00:00:00.000Z',
}

describe('document-store: CRUD de documentos, notas y versiones', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    useDocumentStore.setState(initialState)
    branchStoreMock.getState.mockReturnValue({ activeBranchId: null, branches: [] })
  })

  afterEach(() => {
    useDocumentStore.setState(initialState)
  })

  it('crea un documento contenedor con su pestaña inicial y recarga el árbol', async () => {
    documentsApiMock.create
      .mockResolvedValueOnce(documentFixture)
      .mockResolvedValueOnce({ ...documentFixture, id: 'tab-1', type: 'chapter', parentId: 'doc-1' })
    documentsApiMock.getTree.mockResolvedValue([node])

    const created = await useDocumentStore.getState().createDocument({ title: 'Capítulo 1', projectId: 'folder-1' })

    expect(documentsApiMock.create).toHaveBeenCalledTimes(2)
    expect(documentsApiMock.create).toHaveBeenLastCalledWith(expect.objectContaining({
      type: 'chapter',
      parentId: 'doc-1',
      projectId: 'folder-1',
    }))
    expect(documentsApiMock.getTree).toHaveBeenCalledWith('folder-1')
    expect(created.id).toBe('doc-1')
  })

  it('actualiza el documento abierto y su título en el árbol', async () => {
    useDocumentStore.setState({ documentTree: [node], currentDocument: documentFixture })
    documentsApiMock.update.mockResolvedValue({ ...documentFixture, title: 'Nuevo título' })

    await useDocumentStore.getState().updateDocument('doc-1', { title: 'Nuevo título' })

    expect(useDocumentStore.getState().currentDocument?.title).toBe('Nuevo título')
    expect(useDocumentStore.getState().documentTree[0].title).toBe('Nuevo título')
  })

  it('guarda el error cuando falla una actualización', async () => {
    documentsApiMock.update.mockRejectedValue(new Error('sin red'))
    await useDocumentStore.getState().updateDocument('doc-1', { title: 'x' })
    expect(useDocumentStore.getState().error).toBe('sin red')
  })

  it('duplica un documento y recarga el árbol de la carpeta abierta', async () => {
    useDocumentStore.setState({ currentProject: project })
    documentsApiMock.duplicate.mockResolvedValue({ ...documentFixture, id: 'doc-2' })
    documentsApiMock.getTree.mockResolvedValue([node])

    const duplicated = await useDocumentStore.getState().duplicateDocument('doc-1')

    expect(duplicated.id).toBe('doc-2')
    expect(documentsApiMock.getTree).toHaveBeenCalledWith('folder-1')
    expect(toastMock.success).toHaveBeenCalled()
  })

  it('reordena de forma optimista y revierte si la API falla', async () => {
    const second = { ...node, id: 'doc-2', title: 'Capítulo 2', order: 1 }
    useDocumentStore.setState({ currentProject: project, documentTree: [node, second] })
    documentsApiMock.reorder.mockRejectedValue(new Error('boom'))

    await useDocumentStore.getState().reorderDocuments(null, ['doc-2', 'doc-1'])

    expect(documentsApiMock.reorder).toHaveBeenCalledWith('folder-1', null, ['doc-2', 'doc-1'])
    expect(useDocumentStore.getState().documentTree.map((item) => item.id)).toEqual(['doc-1', 'doc-2'])
    expect(toastMock.error).toHaveBeenCalled()
  })

  it('elimina un documento, limpia el actual y recarga el árbol', async () => {
    useDocumentStore.setState({ currentProject: project, currentDocument: documentFixture, documentTree: [node] })
    documentsApiMock.delete.mockResolvedValue(undefined)
    documentsApiMock.getTree.mockResolvedValue([])

    await useDocumentStore.getState().deleteDocument('doc-1')

    expect(documentsApiMock.delete).toHaveBeenCalledWith('doc-1')
    expect(useDocumentStore.getState().currentDocument).toBeNull()
    expect(useDocumentStore.getState().documentTree).toEqual([])
    expect(activityMock.removeByDocument).toHaveBeenCalledWith('doc-1')
    expect(toastMock.success).toHaveBeenCalled()
  })

  it('carga y mezcla las notas del documento raíz y de la subpestaña', async () => {
    const rootNote = { ...noteFixture, id: 'nr', documentId: 'doc-1' }
    const tabNote = { ...noteFixture, id: 'nt', documentId: 'tab-1' }
    notesApiMock.list.mockImplementation((id: string) => Promise.resolve(id === 'doc-1' ? [rootNote] : [rootNote, tabNote]))

    await useDocumentStore.getState().loadNotes('doc-1', 'tab-1')

    expect(notesApiMock.list).toHaveBeenCalledTimes(2)
    expect(useDocumentStore.getState().notes.map((item) => item.id)).toEqual(['nr', 'nt'])
  })

  it('crea, actualiza y elimina notas de la pared', async () => {
    notesApiMock.create.mockResolvedValue(noteFixture)
    await useDocumentStore.getState().createNote('doc-1', { title: 'Nota' })
    expect(useDocumentStore.getState().notes[0].id).toBe('n1')

    notesApiMock.update.mockResolvedValue({ ...noteFixture, title: 'Editada' })
    await useDocumentStore.getState().updateNote('n1', { title: 'Editada' })
    expect(useDocumentStore.getState().notes[0].title).toBe('Editada')

    notesApiMock.delete.mockResolvedValue(undefined)
    await useDocumentStore.getState().deleteNote('n1')
    expect(useDocumentStore.getState().notes).toEqual([])
  })

  it('restaura una versión sobre el documento abierto', async () => {
    useDocumentStore.setState({ currentDocument: documentFixture })
    versionsApiMock.restore.mockResolvedValue({ ...documentFixture, title: 'Restaurado' })

    await useDocumentStore.getState().restoreVersion('v1')

    expect(useDocumentStore.getState().currentDocument?.title).toBe('Restaurado')
    expect(toastMock.success).toHaveBeenCalled()
  })

  it('elimina una versión de la lista local', async () => {
    useDocumentStore.setState({ versions: [versionFixture] })
    versionsApiMock.delete.mockResolvedValue(undefined)

    await useDocumentStore.getState().deleteVersion('v1')

    expect(versionsApiMock.delete).toHaveBeenCalledWith('v1')
    expect(useDocumentStore.getState().versions).toEqual([])
  })

  it('elimina un proyecto abierto y limpia el estado dependiente', async () => {
    useDocumentStore.setState({ projects: [project], currentProject: project, currentDocument: documentFixture, documentTree: [node] })
    projectsApiMock.delete.mockResolvedValue(undefined)

    await useDocumentStore.getState().deleteProject('folder-1')

    expect(useDocumentStore.getState().projects).toEqual([])
    expect(useDocumentStore.getState().currentProject).toBeNull()
    expect(useDocumentStore.getState().currentDocument).toBeNull()
    expect(activityMock.removeByFolder).toHaveBeenCalledWith('folder-1')
  })
})
