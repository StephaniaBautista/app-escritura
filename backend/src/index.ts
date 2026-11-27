import './lib/load-env.js'
import Fastify, { type FastifyRequest } from 'fastify'
import cors from '@fastify/cors'
import helmet from '@fastify/helmet'
import rateLimit from '@fastify/rate-limit'
import multipart from '@fastify/multipart'
import swagger from '@fastify/swagger'
import swaggerUi from '@fastify/swagger-ui'
import { authRoutes } from './routes/auth.js'
import { projectRoutes } from './routes/projects.js'
import { documentRoutes } from './routes/documents.js'
import { noteRoutes } from './routes/notes.js'
import { versionRoutes } from './routes/versions.js'
import { settingsRoutes } from './routes/settings.js'
import { autoVersionRoutes } from './routes/auto-version.js'
import { branchRoutes } from './routes/branches.js'
import { optionsRoutes } from './routes/options.js'
import { adminOptionsRoutes } from './routes/admin-options.js'
import { adminRolesRoutes } from './routes/admin-roles.js'
import { adminUsersRoutes } from './routes/admin-users.js'
import { adminAiUsageRoutes } from './routes/admin-ai-usage.js'
import { meRoutes } from './routes/me.js'
import { activityRoutes } from './routes/activity.js'
import { i18nRoutes } from './routes/i18n.js'
import { storyBankRoutes } from './routes/story-bank.js'
import { characterRoutes } from './routes/characters.js'
import { characterOptionsRoutes } from './routes/character-options.js'
import { storySectionsRoutes } from './routes/story-sections.js'
import { timelineRoutes } from './routes/timeline.js'
import { relationshipRoutes } from './routes/relationships.js'
import { diagramRoutes } from './routes/diagrams.js'
import { worldbuildingRoutes } from './routes/worldbuilding.js'
import { mapRoutes } from './routes/maps.js'
import { ocrRoutes } from './routes/ocr.js'
import { structureRoutes } from './routes/structure.js'
import { subplotsRoutes } from './routes/subplots.js'
import { statsRoutes } from './routes/stats.js'
import { aiRoutes } from './routes/ai.js'
import { exportRoutes } from './routes/export.js'
import { tagsRoutes } from './routes/tags.js'
import { sharingRoutes } from './routes/sharing.js'
import { MAX_OCR_UPLOAD_BYTES } from './services/ocr-service.js'
import { optionsService } from './services/options-service.js'
import { roleService } from './services/role-service.js'
import { storyBankService } from './services/story-bank-service.js'
import { characterOptionService } from './services/character-option-service.js'
import { storySectionService } from './services/story-section-service.js'
import { listPresetStatus } from './lib/ai-presets.js'

function redactUrl(url: string): string {
  return url
    .replace(/(\/shared\/)[A-Za-z0-9_-]+/g, '$1[REDACTED]')
    .replace(/([?&]token=)[^&]+/g, '$1[REDACTED]')
}

function trustProxySetting(): boolean | number {
  const value = process.env.TRUST_PROXY
  if (value === 'true') return 1
  const hops = Number.parseInt(value ?? '', 10)
  return Number.isFinite(hops) && hops > 0 ? hops : false
}

const app = Fastify({
  logger: {
    level: 'info',
    serializers: {
      req: (request: FastifyRequest) => ({
        method: request.method,
        url: redactUrl(request.url),
        host: request.headers.host,
        remoteAddress: request.ip,
      }),
    },
  },
  trustProxy: trustProxySetting(),
})

// Swagger/OpenAPI configuration
await app.register(swagger, {
  openapi: {
    openapi: '3.0.0',
    info: {
      title: 'Archivum API',
      description: 'API de la plataforma de escritura creativa con IA',
      version: '0.1.0',
      contact: {
        name: 'Archivum Team',
        email: 'support@archivum.app',
      },
    },
    servers: [
      {
        url: 'http://localhost:3001',
        description: 'Development server',
      },
    ],
    components: {
      securitySchemes: {
        cookieAuth: {
          type: 'apiKey',
          in: 'cookie',
          name: 'better-auth.session_token',
          description: 'Session cookie set by Better Auth on login. Sent automatically by the browser.',
        },
      },
    },
    tags: [
      { name: 'Auth', description: 'Endpoints de autenticación' },
      { name: 'Projects', description: 'Gestión de proyectos' },
      { name: 'Documents', description: 'Gestión de documentos, capítulos y subpáginas' },
      { name: 'Notes', description: 'Notas tipo post-it por documento' },
      { name: 'Versions', description: 'Versionado lineal (snapshots) por documento' },
      { name: 'AutoVersion', description: 'Versionado automático por triggers' },
      { name: 'Branches', description: 'Ramas de versionado (Git-like)' },
      { name: 'Settings', description: 'Configuración de usuario' },
      { name: 'Characters', description: 'Gestión de personajes' },
      { name: 'Statistics', description: 'Writing totals, active time and historical streaks' },
      { name: 'AI', description: 'Integración con IA' },
      { name: 'Story Options', description: 'Opciones reutilizables del wizard de creación' },
      { name: 'Character Options', description: 'Catálogo estático de opciones del formulario de personaje (M41)' },
      { name: 'Story Sections', description: 'Secciones estándar de estructura de historia (M41)' },
      { name: 'i18n', description: 'Traducciones por namespace (público, cacheado)' },
      { name: 'Worldbuilding', description: 'Lore, razas, glosario, criaturas y mapas (Fase 7, M70)' },
      { name: 'OCR', description: 'Extracción de texto de imágenes y PDFs escaneados (Fase 7)' },
      { name: 'Structure', description: 'Tablero de estructura por columnas y tarjetas (Fase 8)' },
      { name: 'Subplots', description: 'Gestión de subtramas del proyecto (Fase 8)' },
      { name: 'Export', description: 'Exportación PDF, Markdown, HTML y AO3 (Fase 11)' },
      { name: 'Tags', description: 'Etiquetas AO3 por obra (Fase 12)' },
      { name: 'Sharing', description: 'Links compartidos y comentarios de beta readers (Fase 12)' },
    ],
  },
})

if (process.env.NODE_ENV === 'development') {
  await app.register(swaggerUi, {
    routePrefix: '/docs',
    uiConfig: {
      docExpansion: 'list',
      deepLinking: true,
    },
  })
}

// Plugins
const allowedOrigins = (process.env.CORS_ORIGINS || 'http://localhost:5173')
  .split(',')
  .map((o) => o.trim())

await app.register(cors, {
  origin: allowedOrigins,
  credentials: true,
})

await app.register(helmet)

await app.register(multipart, {
  limits: { fileSize: MAX_OCR_UPLOAD_BYTES, files: 1 },
})

await app.register(rateLimit, {
  max: parseInt(process.env.RATE_MAX ?? '100', 10),
  timeWindow: '1 minute',
  // /api/i18n son recursos estáticos (allowlist + cache + ETag) que cada page
  // load consume ~15 veces; no cuentan para el presupuesto anti-brute-force.
  allowList: (request) => request.url.startsWith('/api/i18n/'),
})

// Health check
app.get('/health', {
  schema: {
    description: 'Health check endpoint',
    tags: ['System'],
    response: {
      200: {
        type: 'object',
        properties: {
          status: { type: 'string' },
          timestamp: { type: 'string' },
        },
      },
    },
  },
}, async () => {
  return { status: 'ok', timestamp: new Date().toISOString() }
})

// Auth routes
await app.register(authRoutes, { prefix: '/api' })

// Project routes
await app.register(projectRoutes, { prefix: '/api' })

// Document routes
await app.register(documentRoutes, { prefix: '/api' })

// Note routes
await app.register(noteRoutes, { prefix: '/api' })

// Version routes
await app.register(versionRoutes, { prefix: '/api' })

// Settings routes
await app.register(settingsRoutes, { prefix: '/api' })

// Auto-version routes
await app.register(autoVersionRoutes, { prefix: '/api' })

// Branch routes
await app.register(branchRoutes, { prefix: '/api' })

// Story options routes
await app.register(optionsRoutes, { prefix: '/api' })

// Admin moderation routes (Fase 04c)
await app.register(adminOptionsRoutes, { prefix: '/api' })

// Admin roles + users routes (Fase 04c)
await app.register(adminRolesRoutes, { prefix: '/api' })
await app.register(adminUsersRoutes, { prefix: '/api' })
await app.register(adminAiUsageRoutes, { prefix: '/api' })

// Current user (role + permissions)
await app.register(meRoutes, { prefix: '/api' })

// Activity feed routes (M29)
await app.register(activityRoutes, { prefix: '/api' })

// i18n translation namespaces (M31)
await app.register(i18nRoutes, { prefix: '/api' })

// Story bank (questions + structure templates, Fase 4 Slice 5)
await app.register(storyBankRoutes, { prefix: '/api' })

// Characters (Fase 5)
await app.register(characterRoutes, { prefix: '/api' })

// Static catalogs (M41): character form options + standard story sections
await app.register(characterOptionsRoutes, { prefix: '/api' })
await app.register(storySectionsRoutes, { prefix: '/api' })

// Fase 6: timeline + relationships + diagrams
await app.register(timelineRoutes, { prefix: '/api' })
await app.register(relationshipRoutes, { prefix: '/api' })
await app.register(diagramRoutes, { prefix: '/api' })

// Fase 7: lore + worldbuilding
await app.register(worldbuildingRoutes, { prefix: '/api' })
await app.register(mapRoutes, { prefix: '/api' })

// Fase 7: OCR de imágenes y PDFs escaneados
await app.register(ocrRoutes, { prefix: '/api' })

// Fase 8: estructura (tablero) + subtramas
await app.register(structureRoutes, { prefix: '/api' })
await app.register(subplotsRoutes, { prefix: '/api' })
await app.register(aiRoutes, { prefix: '/api' })
await app.register(statsRoutes, { prefix: '/api' })
await app.register(exportRoutes, { prefix: '/api' })
// Fase 12: etiquetas AO3 por obra + compartir con beta readers
await app.register(tagsRoutes, { prefix: '/api' })
await app.register(sharingRoutes, { prefix: '/api' })

if (process.env.NODE_ENV === 'development') {
  app.register(async function apiRoutes(app) {
    app.get('/api/test', {
      schema: {
        description: 'Test endpoint',
        tags: ['System'],
        response: {
          200: {
            type: 'object',
            properties: {
              message: { type: 'string' },
            },
          },
        },
      },
    }, async () => {
      return { message: 'API funcionando' }
    })
  }, { prefix: '/api' })
}

// Start server
const start = async () => {
  try {
    const port = parseInt(process.env.PORT || '3001', 10)
    await app.listen({ port, host: '0.0.0.0' })
    const ready = listPresetStatus().filter((item) => item.available).map((item) => item.id)
    console.log(`Server running on http://localhost:${port}`)
    console.log(`Swagger docs available at http://localhost:${port}/docs`)
    console.log(`AI modes ready: ${ready.length ? ready.join(', ') : 'none'}`)
  } catch (err) {
    app.log.error(err)
    process.exit(1)
  }

  const safeSeed = async (label: string, run: () => Promise<unknown>) => {
    try {
      await run()
    } catch (err) {
      app.log.error(err, `Seed "${label}" failed, continuing without it`)
    }
  }

  await safeSeed('story options', async () => {
    const seeded = await optionsService.seedDefaults()
    if (seeded > 0) console.log(`Seeded ${seeded} default story options`)
  })

  await safeSeed('roles', async () => {
    const seeded = await roleService.seedDefaults()
    if (seeded > 0) console.log(`Seeded ${seeded} default roles`)
  })

  await safeSeed('story bank', async () => {
    const seededBank = await storyBankService.seedDefaults()
    if (seededBank.questions > 0 || seededBank.templates > 0) {
      console.log(`Seeded ${seededBank.questions} questions and ${seededBank.templates} templates`)
    }
  })

  await safeSeed('character options', async () => {
    const seeded = await characterOptionService.seedDefaults()
    if (seeded > 0) console.log(`Seeded ${seeded} default character options`)
  })

  await safeSeed('story sections', async () => {
    const seeded = await storySectionService.seedDefaults()
    if (seeded > 0) console.log(`Seeded ${seeded} default story sections`)
  })
}

start()
