import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

// ZYAM POS v4 — hash routing (static hosting, Cloudflare Pages).
// Chunk split: landing only in the first chunk; every page lazy.
// Old Chromebooks: ship ES2019 so the bundle parses on Chrome 73+.
// Vite 6's default (baseline-widely-available, ~Chrome 107) would
// silently fail to run on an un-updated old device.
export default defineConfig({
  plugins: [react(), tailwindcss()],
  build: {
    outDir: 'dist',
    sourcemap: false,
    target: 'es2019',
    chunkSizeWarningLimit: 600,
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('node_modules')) {
            if (id.includes('@supabase')) return 'vendor-supabase'
            if (id.includes('react')) return 'vendor-react'
            return 'vendor'
          }
          if (id.includes('/pages/admin/')) return 'admin'
          if (id.includes('/pages/modes/')) {
            const base = id.split('/').pop().replace(/\.(jsx|js)$/, '')
            return `mode-${base.toLowerCase()}`
          }
          if (id.includes('/pages/pos/') || id.includes('/pages/school/')) return 'pos'
          if (id.includes('/pages/')) return 'pages'
        },
      },
    },
  },
  server: {
    port: 5173,
  },
})
