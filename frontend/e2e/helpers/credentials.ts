const password = process.env.E2E_PASSWORD

if (!password) {
  throw new Error('E2E_PASSWORD no está definido. Crea frontend/.env.e2e o expórtalo antes de ejecutar Playwright.')
}

export const E2E_PASSWORD: string = password
export const ADMIN_EMAIL = process.env.E2E_ADMIN_EMAIL ?? 'test@archivum.app'
