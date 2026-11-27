import { betterAuth } from 'better-auth'
import { prismaAdapter } from 'better-auth/adapters/prisma'
import { prisma } from './prisma.js'
import { sendEmail } from './email.js'

const baseURL = process.env.BETTER_AUTH_URL || 'http://localhost:3001'
const isProduction = process.env.NODE_ENV === 'production'
const googleClientId = process.env.GOOGLE_CLIENT_ID
const googleClientSecret = process.env.GOOGLE_CLIENT_SECRET
const socialProviders = googleClientId && googleClientSecret && googleClientId !== 'your-google-client-id'
  ? { google: { clientId: googleClientId, clientSecret: googleClientSecret } }
  : undefined

export const auth = betterAuth({
  baseURL,
  database: prismaAdapter(prisma, {
    provider: 'postgresql',
  }),
  emailAndPassword: {
    enabled: true,
    requireEmailVerification: isProduction,
    revokeSessionsOnPasswordReset: true,
    sendResetPassword: async ({ user, url }) => {
      await sendEmail({
        to: user.email,
        subject: 'Recupera tu contraseña - Archivum',
        html: `
          <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
            <h2 style="color: #b44a2d;">Recupera tu contraseña</h2>
            <p>Hola ${escapeHtml(user.name || 'escritor')},</p>
            <p>Recibimos una solicitud para restablecer tu contraseña.</p>
            <p>Haz clic en el siguiente botón para crear una nueva contraseña:</p>
            <a href="${url}" style="display: inline-block; background: #b44a2d; color: white; padding: 12px 24px; text-decoration: none; border-radius: 8px; margin: 16px 0;">
              Restablecer contraseña
            </a>
            <p style="color: #666; font-size: 14px;">Si no solicitaste este cambio, puedes ignorar este correo.</p>
            <p style="color: #666; font-size: 14px;">Este enlace expira en 1 hora.</p>
            <hr style="border: none; border-top: 1px solid #eee; margin: 24px 0;" />
            <p style="color: #999; font-size: 12px;">Archivum - Plataforma de escritura creativa</p>
          </div>
        `,
      })
    },
  },
  user: {
    additionalFields: {
      role: {
        type: 'string',
        required: false,
        defaultValue: 'user',
        input: false,
      },
    },
  },
  ...(socialProviders && { socialProviders }),
  session: {
    expiresIn: 60 * 60 * 24 * 30,
    updateAge: 60 * 60 * 24,
    cookieCache: {
      enabled: false,
    },
  },
  advanced: {
    useSecureCookies: isProduction,
    crossSubDomainCookies: {
      enabled: false,
    },
  },
  trustedOrigins: isProduction
    ? [process.env.FRONTEND_URL || 'https://app-escritura.vercel.app']
    : [
        'http://localhost:5173',
        'http://localhost:5175',
        'http://localhost:3001',
        process.env.FRONTEND_URL || 'https://app-escritura.vercel.app',
      ],
})

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

export type Session = typeof auth.$Infer.Session
