import { defineConfig } from 'vite'

export default defineConfig(({ mode }) => ({
  build: mode === 'demo' ? { rollupOptions: { input: 'demo.html' } } : undefined,
  server: {
    host: '127.0.0.1',
    port: 5173,
    strictPort: true,
    proxy: { '/api': 'http://127.0.0.1:8765' },
  },
}))
