import { defineConfig } from 'vitest/config'

// A relative base serves the same build from the dev server, a preview and the GitHub Pages project path.
export default defineConfig({
  base: './',
  build: {
    chunkSizeWarningLimit: 1200,
    rollupOptions: {
      input: { main: 'index.html', sounds: 'sounds.html' }, // [AUD-6] the listening page ships with the game
      output: {
        manualChunks(id: string) {
          if (id.includes('node_modules/three')) return 'three'
          return undefined
        },
      },
    },
  },
  test: { environment: 'node', include: ['tests/unit/**/*.test.ts'], testTimeout: 30000 },
})
