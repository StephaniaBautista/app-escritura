import { describe, it, expect, vi, beforeEach } from 'vitest'

const { prismaMock } = vi.hoisted(() => ({
  prismaMock: {
    project: { findFirst: vi.fn() },
    loreEntry: { findMany: vi.fn(), findFirst: vi.fn(), create: vi.fn(), update: vi.fn(), delete: vi.fn(), count: vi.fn() },
    race: { findMany: vi.fn(), findFirst: vi.fn(), create: vi.fn(), update: vi.fn(), delete: vi.fn() },
    glossaryEntry: { findMany: vi.fn(), findFirst: vi.fn(), create: vi.fn(), update: vi.fn(), delete: vi.fn() },
    creature: { findMany: vi.fn(), findFirst: vi.fn(), create: vi.fn(), update: vi.fn(), delete: vi.fn() },
    location: { findMany: vi.fn(), findFirst: vi.fn(), create: vi.fn(), update: vi.fn(), delete: vi.fn() },
    worldRoute: { findMany: vi.fn(), findFirst: vi.fn(), findUnique: vi.fn(), create: vi.fn(), delete: vi.fn() },
  },
}))

vi.mock('../../lib/prisma.js', () => ({ prisma: prismaMock }))

import { worldbuildingService } from '../worldbuilding-service.js'

const projectRow = { id: 'proj-1', name: 'Mi novela', userId: 'user-1' }

describe('worldbuildingService', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  describe('lore', () => {
    it('listLore verifica ownership y lista ordenado', async () => {
      prismaMock.project.findFirst.mockResolvedValue(projectRow)
      prismaMock.loreEntry.findMany.mockResolvedValue([])

      const result = await worldbuildingService.listLore('proj-1', 'user-1')

      expect(prismaMock.loreEntry.findMany).toHaveBeenCalledWith({
        where: { projectId: 'proj-1' },
        orderBy: [{ order: 'asc' }, { createdAt: 'asc' }],
      })
      expect(result).toEqual([])
    })

    it('listLore devuelve null sin ownership', async () => {
      prismaMock.project.findFirst.mockResolvedValue(null)

      expect(await worldbuildingService.listLore('proj-1', 'user-1')).toBeNull()
      expect(prismaMock.loreEntry.findMany).not.toHaveBeenCalled()
    })

    it('createLore normaliza type inválido a custom y usa el contador como order', async () => {
      prismaMock.project.findFirst.mockResolvedValue(projectRow)
      prismaMock.loreEntry.count.mockResolvedValue(3)
      prismaMock.loreEntry.create.mockResolvedValue({ id: 'lore-1' })

      await worldbuildingService.createLore('proj-1', 'user-1', { name: 'Magia', type: 'inexistente' })

      expect(prismaMock.loreEntry.create).toHaveBeenCalledWith({
        data: expect.objectContaining({ name: 'Magia', type: 'custom', order: 3 }),
      })
    })

    it('createLore persiste fuente, coste y usuarios', async () => {
      prismaMock.project.findFirst.mockResolvedValue(projectRow)
      prismaMock.loreEntry.count.mockResolvedValue(0)
      prismaMock.loreEntry.create.mockResolvedValue({ id: 'lore-1' })

      await worldbuildingService.createLore('proj-1', 'user-1', {
        name: 'Runas',
        type: 'magic',
        powerSource: 'Sangre',
        cost: 'Un recuerdo',
        usedBy: 'Círculo norte',
      })

      expect(prismaMock.loreEntry.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          name: 'Runas',
          type: 'magic',
          powerSource: 'Sangre',
          cost: 'Un recuerdo',
          usedBy: 'Círculo norte',
        }),
      })
    })
  })

  describe('race', () => {
    it('createRace usa hasMagic=false por defecto', async () => {
      prismaMock.project.findFirst.mockResolvedValue(projectRow)
      prismaMock.race.create.mockResolvedValue({ id: 'race-1' })

      await worldbuildingService.createRace('proj-1', 'user-1', { name: 'Elfos' })

      expect(prismaMock.race.create).toHaveBeenCalledWith({
        data: expect.objectContaining({ name: 'Elfos', hasMagic: false }),
      })
    })

    it('createRace marca hasMagic si hay magia propia y guarda ficha extendida', async () => {
      prismaMock.project.findFirst.mockResolvedValue(projectRow)
      prismaMock.race.create.mockResolvedValue({ id: 'race-1' })

      await worldbuildingService.createRace('proj-1', 'user-1', {
        name: 'Elfos',
        magicDescription: 'Runas lunares',
        spiritualTraits: 'Vínculo con el bosque',
        lifeExpectancy: '400 años',
        relationsWithOthers: 'Alianza con humanos',
        importantNotes: 'No cortar robles',
      })

      expect(prismaMock.race.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          name: 'Elfos',
          hasMagic: true,
          magicDescription: 'Runas lunares',
          spiritualTraits: 'Vínculo con el bosque',
          lifeExpectancy: '400 años',
          relationsWithOthers: 'Alianza con humanos',
          importantNotes: 'No cortar robles',
        }),
      })
    })

    it('attachRacePdf guarda url y nombre', async () => {
      prismaMock.race.findFirst.mockResolvedValue({ id: 'race-1' })
      prismaMock.race.update.mockResolvedValue({ id: 'race-1', pdfUrl: 'https://x/a.pdf', pdfName: 'ficha.pdf' })

      await worldbuildingService.attachRacePdf('race-1', 'user-1', {
        url: 'https://x/a.pdf',
        name: 'ficha.pdf',
      })

      expect(prismaMock.race.update).toHaveBeenCalledWith({
        where: { id: 'race-1' },
        data: { pdfUrl: 'https://x/a.pdf', pdfName: 'ficha.pdf' },
      })
    })
  })

  describe('routes', () => {
    it('createRoute normaliza el par A<B y crea', async () => {
      prismaMock.project.findFirst.mockResolvedValue(projectRow)
      prismaMock.worldRoute.findUnique.mockResolvedValue(null)
      prismaMock.worldRoute.create.mockResolvedValue({ id: 'route-1', locationAId: 'a', locationBId: 'b' })

      const route = await worldbuildingService.createRoute('proj-1', 'user-1', {
        locationAId: 'b',
        locationBId: 'a',
      })

      expect(prismaMock.worldRoute.findUnique).toHaveBeenCalledWith({
        where: { locationAId_locationBId: { locationAId: 'a', locationBId: 'b' } },
      })
      expect(route).toEqual({ id: 'route-1', locationAId: 'a', locationBId: 'b' })
    })

    it('createRoute devuelve null si A === B', async () => {
      prismaMock.project.findFirst.mockResolvedValue(projectRow)

      expect(await worldbuildingService.createRoute('proj-1', 'user-1', {
        locationAId: 'a',
        locationBId: 'a',
      })).toBeNull()
    })

    it('createRoute devuelve la ruta existente si ya existe', async () => {
      prismaMock.project.findFirst.mockResolvedValue(projectRow)
      prismaMock.worldRoute.findUnique.mockResolvedValue({ id: 'route-existing' })

      const route = await worldbuildingService.createRoute('proj-1', 'user-1', {
        locationAId: 'a',
        locationBId: 'b',
      })

      expect(route).toEqual({ id: 'route-existing' })
      expect(prismaMock.worldRoute.create).not.toHaveBeenCalled()
    })
  })

  describe('creature', () => {
    it('createCreature descarta un dangerType inválido', async () => {
      prismaMock.project.findFirst.mockResolvedValue(projectRow)
      prismaMock.creature.create.mockResolvedValue({ id: 'c-1' })

      await worldbuildingService.createCreature('proj-1', 'user-1', {
        name: 'Wyvern',
        dangerType: 'apocalyptic',
      })

      expect(prismaMock.creature.create).toHaveBeenCalledWith({
        data: expect.objectContaining({ name: 'Wyvern', dangerType: null }),
      })
    })
  })

  describe('remove', () => {
    it('removeLocation devuelve false si no existe', async () => {
      prismaMock.location.findFirst.mockResolvedValue(null)

      expect(await worldbuildingService.removeLocation('loc-1', 'user-1')).toBe(false)
      expect(prismaMock.location.delete).not.toHaveBeenCalled()
    })

    it('removeCreature borra y devuelve true', async () => {
      prismaMock.creature.findFirst.mockResolvedValue({ id: 'c-1' })
      prismaMock.creature.delete.mockResolvedValue({ id: 'c-1' })

      expect(await worldbuildingService.removeCreature('c-1', 'user-1')).toBe(true)
      expect(prismaMock.creature.delete).toHaveBeenCalledWith({ where: { id: 'c-1' } })
    })
  })
})

describe('worldbuildingService: cobertura restante', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('getLore y updateLore respetan ownership y normalizan el tipo', async () => {
    prismaMock.loreEntry.findFirst.mockResolvedValueOnce({ id: 'lore-1' })
    await worldbuildingService.getLore('lore-1', 'user-1')
    expect(prismaMock.loreEntry.findFirst).toHaveBeenCalledWith({ where: { id: 'lore-1', project: { userId: 'user-1' } } })

    prismaMock.loreEntry.findFirst.mockResolvedValueOnce(null)
    expect(await worldbuildingService.updateLore('lore-1', 'user-1', { name: 'x' })).toBeNull()

    prismaMock.loreEntry.findFirst.mockResolvedValueOnce({ id: 'lore-1' })
    prismaMock.loreEntry.update.mockResolvedValue({ id: 'lore-1', type: 'custom' })
    await worldbuildingService.updateLore('lore-1', 'user-1', { name: 'Magia', type: 'otro' })
    expect(prismaMock.loreEntry.update).toHaveBeenCalledWith({
      where: { id: 'lore-1' },
      data: expect.objectContaining({ name: 'Magia', type: 'custom' }),
    })
  })

  it('adjunta y limpia el PDF de lore', async () => {
    prismaMock.loreEntry.findFirst.mockResolvedValue({ id: 'lore-1' })
    prismaMock.loreEntry.update.mockResolvedValue({ id: 'lore-1' })

    await worldbuildingService.attachLorePdf('lore-1', 'user-1', { url: 'https://x/a.pdf', name: 'a.pdf' })
    expect(prismaMock.loreEntry.update).toHaveBeenLastCalledWith({
      where: { id: 'lore-1' },
      data: { pdfUrl: 'https://x/a.pdf', pdfName: 'a.pdf' },
    })

    await worldbuildingService.clearLorePdf('lore-1', 'user-1')
    expect(prismaMock.loreEntry.update).toHaveBeenLastCalledWith({
      where: { id: 'lore-1' },
      data: { pdfUrl: null, pdfName: null },
    })
  })

  it('elimina lore solo si pertenece al usuario', async () => {
    prismaMock.loreEntry.findFirst.mockResolvedValueOnce(null)
    expect(await worldbuildingService.removeLore('lore-1', 'user-1')).toBeNull()
    prismaMock.loreEntry.findFirst.mockResolvedValueOnce({ id: 'lore-1' })
    prismaMock.loreEntry.delete.mockResolvedValue({ id: 'lore-1' })
    expect(await worldbuildingService.removeLore('lore-1', 'user-1')).toEqual({ id: 'lore-1' })
    expect(prismaMock.loreEntry.delete).toHaveBeenCalledWith({ where: { id: 'lore-1' } })
  })

  it('lista y obtiene razas con ownership', async () => {
    prismaMock.project.findFirst.mockResolvedValueOnce(projectRow)
    prismaMock.race.findMany.mockResolvedValue([{ id: 'race-1' }])
    expect(await worldbuildingService.listRaces('proj-1', 'user-1')).toEqual([{ id: 'race-1' }])
    expect(prismaMock.race.findMany).toHaveBeenCalledWith({ where: { projectId: 'proj-1' }, orderBy: { name: 'asc' } })

    prismaMock.project.findFirst.mockResolvedValueOnce(null)
    expect(await worldbuildingService.listRaces('proj-1', 'user-1')).toBeNull()

    prismaMock.race.findFirst.mockResolvedValue({ id: 'race-1' })
    expect(await worldbuildingService.getRace('race-1', 'user-1')).toEqual({ id: 'race-1' })
  })

  it('actualiza una raza recortando la magia y devuelve null si no existe', async () => {
    prismaMock.race.findFirst.mockResolvedValueOnce(null)
    expect(await worldbuildingService.updateRace('race-1', 'user-1', { name: 'Elfos' })).toBeNull()

    prismaMock.race.findFirst.mockResolvedValueOnce({ id: 'race-1' })
    prismaMock.race.update.mockResolvedValue({ id: 'race-1' })
    await worldbuildingService.updateRace('race-1', 'user-1', { name: 'Elfos', magicDescription: '   ' })
    expect(prismaMock.race.update).toHaveBeenCalledWith({
      where: { id: 'race-1' },
      data: expect.objectContaining({ magicDescription: null, hasMagic: false }),
    })
  })

  it('limpia el PDF y gestiona la imagen de raza', async () => {
    prismaMock.race.findFirst.mockResolvedValue({ id: 'race-1' })
    prismaMock.race.update.mockResolvedValue({ id: 'race-1' })

    await worldbuildingService.clearRacePdf('race-1', 'user-1')
    expect(prismaMock.race.update).toHaveBeenLastCalledWith({ where: { id: 'race-1' }, data: { pdfUrl: null, pdfName: null } })

    await worldbuildingService.attachRaceImage('race-1', 'user-1', 'https://x/a.png')
    expect(prismaMock.race.update).toHaveBeenLastCalledWith({ where: { id: 'race-1' }, data: { imageUrl: 'https://x/a.png' } })

    await worldbuildingService.clearRaceImage('race-1', 'user-1')
    expect(prismaMock.race.update).toHaveBeenLastCalledWith({ where: { id: 'race-1' }, data: { imageUrl: null } })
  })

  it('elimina una raza con ownership', async () => {
    prismaMock.race.findFirst.mockResolvedValueOnce(null)
    expect(await worldbuildingService.removeRace('race-1', 'user-1')).toBeNull()
    prismaMock.race.findFirst.mockResolvedValueOnce({ id: 'race-1' })
    prismaMock.race.delete.mockResolvedValue({ id: 'race-1' })
    expect(await worldbuildingService.removeRace('race-1', 'user-1')).toEqual({ id: 'race-1' })
  })

  it('gestiona el glosario completo', async () => {
    prismaMock.project.findFirst.mockResolvedValueOnce(projectRow)
    prismaMock.glossaryEntry.findMany.mockResolvedValue([{ id: 'g1' }])
    expect(await worldbuildingService.listGlossary('proj-1', 'user-1')).toEqual([{ id: 'g1' }])

    prismaMock.project.findFirst.mockResolvedValueOnce(projectRow)
    prismaMock.glossaryEntry.create.mockResolvedValue({ id: 'g1' })
    await worldbuildingService.createGlossary('proj-1', 'user-1', { word: 'Aria' })
    expect(prismaMock.glossaryEntry.create).toHaveBeenCalledWith({
      data: { projectId: 'proj-1', word: 'Aria', pronunciation: null, meaning: null },
    })

    prismaMock.glossaryEntry.findFirst.mockResolvedValueOnce(null)
    expect(await worldbuildingService.updateGlossary('g1', 'user-1', { word: 'Aria' })).toBeNull()

    prismaMock.glossaryEntry.findFirst.mockResolvedValueOnce({ id: 'g1' })
    prismaMock.glossaryEntry.update.mockResolvedValue({ id: 'g1' })
    await worldbuildingService.updateGlossary('g1', 'user-1', { word: 'Aria', meaning: 'Aire' })
    expect(prismaMock.glossaryEntry.update).toHaveBeenCalledWith({
      where: { id: 'g1' },
      data: { word: 'Aria', pronunciation: undefined, meaning: 'Aire' },
    })

    prismaMock.glossaryEntry.findFirst.mockResolvedValueOnce({ id: 'g1' })
    prismaMock.glossaryEntry.delete.mockResolvedValue({ id: 'g1' })
    expect(await worldbuildingService.removeGlossary('g1', 'user-1')).toBe(true)
  })

  it('lista y obtiene criaturas', async () => {
    prismaMock.project.findFirst.mockResolvedValueOnce(projectRow)
    prismaMock.creature.findMany.mockResolvedValue([{ id: 'c1' }])
    expect(await worldbuildingService.listCreatures('proj-1', 'user-1')).toEqual([{ id: 'c1' }])
    expect(prismaMock.creature.findMany).toHaveBeenCalledWith({ where: { projectId: 'proj-1' }, orderBy: { name: 'asc' } })

    prismaMock.creature.findFirst.mockResolvedValue({ id: 'c1' })
    expect(await worldbuildingService.getCreature('c1', 'user-1')).toEqual({ id: 'c1' })
  })

  it('actualiza una criatura normalizando el peligro y gestiona su imagen', async () => {
    prismaMock.creature.findFirst.mockResolvedValueOnce(null)
    expect(await worldbuildingService.updateCreature('c1', 'user-1', { name: 'Wyvern' })).toBeNull()

    prismaMock.creature.findFirst.mockResolvedValue({ id: 'c1' })
    prismaMock.creature.update.mockResolvedValue({ id: 'c1' })
    await worldbuildingService.updateCreature('c1', 'user-1', { name: 'Wyvern', dangerType: 'extremo' })
    expect(prismaMock.creature.update).toHaveBeenCalledWith({
      where: { id: 'c1' },
      data: expect.objectContaining({ dangerType: null }),
    })

    await worldbuildingService.attachCreatureImage('c1', 'user-1', 'https://x/c.png')
    expect(prismaMock.creature.update).toHaveBeenLastCalledWith({ where: { id: 'c1' }, data: { imageUrl: 'https://x/c.png' } })
    await worldbuildingService.clearCreatureImage('c1', 'user-1')
    expect(prismaMock.creature.update).toHaveBeenLastCalledWith({ where: { id: 'c1' }, data: { imageUrl: null } })
  })

  it('gestiona ubicaciones y sus posiciones', async () => {
    prismaMock.project.findFirst.mockResolvedValueOnce(projectRow)
    prismaMock.location.findMany.mockResolvedValue([{ id: 'loc-1' }])
    expect(await worldbuildingService.listLocations('proj-1', 'user-1')).toEqual([{ id: 'loc-1' }])

    prismaMock.project.findFirst.mockResolvedValueOnce(projectRow)
    prismaMock.location.create.mockResolvedValue({ id: 'loc-1' })
    await worldbuildingService.createLocation('proj-1', 'user-1', { name: 'Puerto' })
    expect(prismaMock.location.create).toHaveBeenCalledWith({
      data: { projectId: 'proj-1', name: 'Puerto', description: null, position: {} },
    })

    prismaMock.location.findFirst.mockResolvedValueOnce(null)
    expect(await worldbuildingService.updateLocation('loc-1', 'user-1', { name: 'Puerto' })).toBeNull()

    prismaMock.location.findFirst.mockResolvedValueOnce({ id: 'loc-1' })
    prismaMock.location.update.mockResolvedValue({ id: 'loc-1' })
    await worldbuildingService.updateLocation('loc-1', 'user-1', { name: 'Puerto', position: { x: 1, y: 2 } })
    expect(prismaMock.location.update).toHaveBeenCalledWith({
      where: { id: 'loc-1' },
      data: { name: 'Puerto', description: undefined, position: { x: 1, y: 2 } },
    })

    prismaMock.location.findFirst.mockResolvedValueOnce({ id: 'loc-1' })
    prismaMock.location.delete.mockResolvedValue({ id: 'loc-1' })
    expect(await worldbuildingService.removeLocation('loc-1', 'user-1')).toBe(true)
  })

  it('lista y elimina rutas con ownership', async () => {
    prismaMock.project.findFirst.mockResolvedValueOnce(projectRow)
    prismaMock.worldRoute.findMany.mockResolvedValue([{ id: 'r1' }])
    expect(await worldbuildingService.listRoutes('proj-1', 'user-1')).toEqual([{ id: 'r1' }])

    prismaMock.worldRoute.findFirst.mockResolvedValueOnce(null)
    expect(await worldbuildingService.removeRoute('r1', 'user-1')).toBe(false)

    prismaMock.worldRoute.findFirst.mockResolvedValueOnce({ id: 'r1' })
    prismaMock.worldRoute.delete.mockResolvedValue({ id: 'r1' })
    expect(await worldbuildingService.removeRoute('r1', 'user-1')).toBe(true)
  })

  it('no crea rutas sin proyecto propio ni sin ambos extremos', async () => {
    prismaMock.project.findFirst.mockResolvedValueOnce(null)
    expect(await worldbuildingService.createRoute('proj-1', 'user-1', { locationAId: 'a', locationBId: 'b' })).toBeNull()

    prismaMock.project.findFirst.mockResolvedValueOnce(projectRow)
    expect(await worldbuildingService.createRoute('proj-1', 'user-1', { locationAId: 'a' })).toBeNull()
  })
})
