import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { viteSingleFile } from 'vite-plugin-singlefile'
import { fileURLToPath } from 'url'
const r = p => fileURLToPath(new URL(p, import.meta.url))
export default defineConfig({
  base: './',
  publicDir: false,
  define: { 'import.meta.env.VITE_OFFLINE': '"1"' },
  plugins: [react(), viteSingleFile({ removeViteModuleLoader: true })],
  resolve: { alias: [{ find: /^\.\/imgsrc$/, replacement: r('./src/imgsrc.single.js') }] },
  build: { outDir: 'dist-single', assetsInlineLimit: 100000000, rollupOptions: { input: r('./index-single.html') } },
})
