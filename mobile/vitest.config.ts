import { defineConfig } from 'vitest/config'

// The shell's pure modules (the bridge, the lock, the links, the texts), and the shell rendered
// whole with its native parts replaced (`src/app.render.test.ts`, in happy-dom by its docblock);
// what needs the phone is tested on the phone (#375, done-when).
export default defineConfig({
  test: { include: ['src/**/*.test.ts'], environment: 'node' },
})
