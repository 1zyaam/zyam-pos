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
    // Multi-page split (Zyam, 2026-12-02): NO single large bundle.
    // Vendor code ships in its own parallel, long-cacheable chunks so the
    // app's own first-load chunk stays small; routes are already lazy
    // (see App.jsx). react-vendor + supabase-vendor change rarely, so the
    // browser caches them across deploys while only the app chunk changes.
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('node_modules/react-dom') || id.includes('node_modules/react/') || id.includes('node_modules/scheduler/')) return 'react-vendor'
          if (id.includes('node_modules/@supabase/')) return 'supabase-vendor'
          return undefined
        },
      },
    },
  },
  server: {
    port: 5173,
  },
})
