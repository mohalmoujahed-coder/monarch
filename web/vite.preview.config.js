// Builds a self-contained offline dashboard preview: PORTAL=admin|merchant npx vite build -c vite.preview.config.js
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { viteSingleFile } from 'vite-plugin-singlefile'
import { fileURLToPath } from 'url'
import fs from 'node:fs'
const r = p => fileURLToPath(new URL(p, import.meta.url))
const portal = ['merchant', 'customer'].includes(process.env.PORTAL) ? process.env.PORTAL : 'admin'
const MAIN = portal === 'customer' ? r('./src/main-single.jsx') : r(`./src/dash/${portal}/main.jsx`)
const DB = r('./src/dash/preview/monarch.db.gz')
const B64 = { 'sql-wasm': r('./node_modules/sql.js/dist/sql-wasm.wasm'), db: DB }
const b64 = { name: 'b64', resolveId: id => id.startsWith('virtual:b64:') ? '\0' + id : null, load: id => id.startsWith('\0virtual:b64:') ? `export default ${JSON.stringify(fs.readFileSync(B64[id.slice(13)]).toString('base64'))}` : null }
const S = p => r('./src/dash/preview/shims/' + p)
export default defineConfig({
  base: './',
  publicDir: false,
  // B8: the customer file talks to the embedded real API (same DB snapshot as the dashboards) — no separate bundled catalogue
  define: { 'import.meta.env.VITE_OFFLINE': '"1"', 'import.meta.env.VITE_EMBEDDED': portal === 'customer' ? '"1"' : '""', __SNAPSHOT_AT__: String(Math.round(fs.statSync(DB).mtimeMs)) },
  plugins: [b64, react(), viteSingleFile({ removeViteModuleLoader: true })],
  resolve: {
    alias: [
      { find: /^PORTAL_MAIN$/, replacement: MAIN },
      { find: /^\.\/imgsrc$/, replacement: r('./src/imgsrc.single.js') },
      { find: /^better-sqlite3$/, replacement: S('sqlite.js') },
      { find: /^express$/, replacement: S('express.js') },
      { find: /^multer$/, replacement: S('multer.js') },
      { find: /^node:(crypto|path|fs|url)$/, replacement: S('node-$1.js') },
      { find: /^\.\/seed\.js$/, replacement: S('seed-stub.js') },
      { find: /^\.\/seed\/geo\.js$/, replacement: S('geo-stub.js') },
      { find: /^\.\.\/boot$/, replacement: r('./src/dash/preview/boot.js') },
      { find: /^\.\/imgurl$/, replacement: r('./src/dash/preview/imgurl.js') },
    ],
  },
  build: { target: 'es2022', minify: !process.env.NOMIN, outDir: 'dist-preview-' + portal, emptyOutDir: true, assetsInlineLimit: 100000000, chunkSizeWarningLimit: 100000, rollupOptions: { input: r(`./${portal}-preview.html`) } },
})
