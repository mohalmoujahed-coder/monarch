import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { fileURLToPath } from 'url'
const r = p => fileURLToPath(new URL(p, import.meta.url))
// Customer app (/), Super Admin dashboard (/admin) and Merchant dashboard (/merchant) share one build and one API.
// In dev, Vite proxies /api and /uploads to the Laravel backend (php artisan serve, port 8000).
const API = process.env.MONARCH_API || 'http://127.0.0.1:8000'
export default defineConfig({
  base: '/',
  plugins: [react()],
  server: { host: '0.0.0.0', port: 5173, allowedHosts: true, proxy: { '/api': API, '/uploads': API } },
  preview: { host: '0.0.0.0', port: 4174, allowedHosts: true, proxy: { '/api': API, '/uploads': API } },
  build: {
    rollupOptions: { input: { main: r('./index.html'), admin: r('./admin.html'), merchant: r('./merchant.html') } },
    chunkSizeWarningLimit: 900,
  },
})
