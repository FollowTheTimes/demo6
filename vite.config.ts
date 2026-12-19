import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  server: {
    proxy: { '/api': 'http://127.0.0.1:8766' },
    fs: { deny: ['.env*', '*.{crt,pem}', '**/.git/**', '**/apikey*', '**/.runtime/**', '**/server/**'] },
  },
  build: { rollupOptions: { output: { manualChunks: { three: ['three'] } } } },
})
