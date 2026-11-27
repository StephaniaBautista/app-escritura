import { defineConfig } from 'vitest/config'
import path from 'node:path'

export default defineConfig({
  resolve: {
    alias: {
      '@': path.resolve(import.meta.dirname, './src'),
      '@generated': path.resolve(import.meta.dirname, './generated'),
    },
  },
  test: {
    environment: 'node',
    exclude: ['**/node_modules/**', '**/dist/**', '**/cypress/**', '**/.{idea,git,cache,output,temp}/**'],
    coverage: {
      provider: 'v8',
      reporter: ['text-summary', 'json-summary'],
      exclude: ['src/test/**', '**/__tests__/**'],
      thresholds: { statements: 84, branches: 75, functions: 90, lines: 90 },
    },
  },
})
