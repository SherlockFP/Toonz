import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { defineConfig } from 'vite'
import pkg from './package.json' with { type: 'json' }

const { version } = pkg

export default defineConfig({
  base: './',
  define: { __APP_VERSION__: JSON.stringify(version) },
  build: {
    target: 'es2022',
    chunkSizeWarningLimit: 600,
    // three.js changes rarely: its own chunk stays cached across game updates
    rollupOptions: { output: { manualChunks: (id) => (id.includes('node_modules/three') ? 'three' : undefined) } },
  },
  server: { host: true },
  plugins: [{
    // each release gets its own service-worker cache, so the old one is dropped on activate
    name: 'sw-version',
    apply: 'build',
    writeBundle(opts) {
      const f = join(opts.dir!, 'sw.js')
      writeFileSync(f, readFileSync(f, 'utf8').replace('__APP_VERSION__', version))
    },
  }],
})
