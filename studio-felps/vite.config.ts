import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
export default defineConfig({
  plugins: [react()],
  build: { outDir: 'dist', chunkSizeWarningLimit: 1500, rollupOptions: { input: { app: 'index.html', render: 'render.html' } } },
  test: { include: ['tests/*.test.ts'], testTimeout: 60000 },
} as never)
