import { fileURLToPath } from 'node:url'
import { defineConfig, type UserConfig } from 'vite'
import vue from '@vitejs/plugin-vue'

// the server's port: PORT, as the server reads it, so `PORT=3002 npm run dev` moves both ends
const SERVER = `127.0.0.1:${process.env.PORT ?? 3001}`

/** The demo on the website (`--mode demo`): the client without a server, as plain files that work in any folder. */
const demo: UserConfig = {
  base: './',
  resolve: { alias: [{ find: /^\.\.?\/api$/, replacement: fileURLToPath(new URL('src/api.demo.ts', import.meta.url)) }] },
  // The demo keeps nothing in the browser either: everything that reads or writes this storage copes without it.
  define: { localStorage: 'undefined' },
  // the fixture catalog, with its license, is published as it is
  publicDir: '../server/catalog',
  build: { outDir: '../site/demo', emptyOutDir: true, license: { fileName: 'licenses.md' } },
  // `vite preview` answers 404 for a missing file, as GitHub Pages does, not with the page
  appType: 'mpa',
}

export default defineConfig(({ mode }) => ({
  ...(mode === 'demo' ? demo : {}),
  plugins: [vue()],
  server: {
    // The server only answers requests whose Origin matches their Host, so the proxy passes the browser's Host on as it is
    // (the short form, '/api': url, would replace it with the server's address).
    proxy: {
      '/api': { target: `http://${SERVER}`, changeOrigin: false },
      '/ws': { target: `ws://${SERVER}`, ws: true },
    },
  },
}))
