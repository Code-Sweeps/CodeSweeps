import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'

const root = fileURLToPath(new URL('.', import.meta.url))

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  test: {
    environment: 'happy-dom',
  },
  // The vision worker is an ES module in dev and in the build alike.
  worker: {
    format: 'es',
  },
  build: {
    rolldownOptions: {
      input: {
        main: resolve(root, 'index.html'),
        capture: resolve(root, 'capture/index.html'),
      },
    },
  },
})
