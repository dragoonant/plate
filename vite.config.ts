import { defineConfig } from 'vitest/config'

// A relative base serves the same build from the dev server, a preview and the GitHub Pages project path.
export default defineConfig({
  base: './',
  build: {
    chunkSizeWarningLimit: 1200,
    rollupOptions: {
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
