# `toContain` on `undefined` passes

Measured on 2026-11-25 with Vitest 5.0.1: `expect(undefined).toContain(fn)` passed. A test
written to prove that a hook was registered stayed green after the hook was removed.

**Conduct:** assert membership as a boolean, `expect(list?.includes(x)).toBe(true)`, or assert
the list is defined first. Mutate once to see it red.
