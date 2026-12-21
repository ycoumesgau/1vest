import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vite'

/**
 * The kit's gallery: `pnpm --filter @1vest/ui gallery` serves it, `gallery:build` writes
 * one self-contained folder (relative paths), opened locally or shared as files. It carries the
 * brand and is not published as a public page.
 */
export default defineConfig({
  root: fileURLToPath(new URL('.', import.meta.url)),
  base: './',
  build: {
    outDir: fileURLToPath(new URL('../dist/gallery', import.meta.url)),
    emptyOutDir: true,
    rolldownOptions: {
      // The kit's client modules say "use client" for Next; a single-page bundle has no use for it.
      onwarn(warning, warn) {
        if (warning.code !== 'MODULE_LEVEL_DIRECTIVE') warn(warning)
      },
    },
  },
})
