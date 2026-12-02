import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

// Zyam POS — Cloudflare Pages (static output -> dist/)
export default defineConfig({
  plugins: [react(), tailwindcss()],
  build: {
    outDir: 'dist',
    sourcemap: false,
    // Old Chromebooks: ship ES2019 so the bundle parses on Chrome 73+.
    // Vite 6's default (baseline-widely-available, ~Chrome 107) would
    // silently fail to run on an un-updated old device.
    target: 'es2019',
  },
  server: {
    port: 5173,
  },
})
