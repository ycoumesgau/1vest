import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    projects: [
      {
        test: {
          name: 'core-unit',
          include: ['apps/core/src/**/*.test.ts'],
          exclude: ['apps/core/src/**/*.db.test.ts'],
          environment: 'node',
          setupFiles: ['apps/core/src/test-env.ts'],
        },
      },
      {
        // Needs TEST_DATABASE_URL: a Postgres the tests may create databases on (full level).
        test: {
          name: 'core-db',
          include: ['apps/core/src/**/*.db.test.ts'],
          environment: 'node',
          setupFiles: ['apps/core/src/test-env.ts'],
          testTimeout: 60_000,
          hookTimeout: 180_000,
        },
      },
      {
        // The UI kit: the copied design system, generated files, every component rendered.
        test: {
          name: 'ui',
          include: ['packages/ui/src/**/*.test.{ts,tsx}'],
          exclude: ['packages/ui/src/**/*.{server,dom}.test.{ts,tsx}'],
          environment: 'node',
        },
      },
      {
        // The kit's client components wired in a DOM (happy-dom): focus, keys, clicks, widths.
        // No layout: what depends on it is measured in a browser, on the gallery.
        test: {
          name: 'ui-dom',
          include: ['packages/ui/src/**/*.dom.test.{ts,tsx}'],
          environment: 'happy-dom',
        },
      },
      {
        // The UI kit's server-safe modules, rendered with React's server build (the condition a
        // server component is bundled with): a client-only hook or a handler fails here.
        ssr: { resolve: { conditions: ['react-server'], externalConditions: ['react-server'] } },
        test: {
          name: 'ui-server',
          include: ['packages/ui/src/**/*.server.test.{ts,tsx}'],
          environment: 'node',
        },
      },
      {
        // The portals' common package: its routes, menus and shells, and the apps' root layouts.
        test: {
          name: 'portal',
          include: ['packages/portal/src/**/*.test.{ts,tsx}'],
          exclude: ['packages/portal/src/dictation/**'],
          environment: 'node',
        },
      },
      {
        // The partner portal's helpers (issue #136): who an order waits on, its progress, links.
        test: {
          name: 'partner',
          include: ['apps/partner/src/**/*.test.{ts,tsx}'],
          environment: 'node',
        },
      },
      {
        // The portals' dictation, its browser engine and its relay: the microphone faked, the
        // kit's TextArea in a DOM (happy-dom).
        test: {
          name: 'dictation',
          include: ['packages/portal/src/dictation/**/*.test.{ts,tsx}'],
          environment: 'happy-dom',
        },
      },
      {
        // The back office's own logic, apart from its screens: paths, the simulated transfer; and
        // a client part in a DOM, where its file asks for happy-dom (`*.dom.test.tsx`).
        test: {
          name: 'backoffice',
          include: ['apps/backoffice/src/**/*.test.ts', 'apps/backoffice/src/**/*.dom.test.tsx'],
          environment: 'node',
        },
      },
      {
        // The investor portal's own guards: its calls of `core` and its server actions, with
        // `core`, the cookies and Next's cache stood in for.
        resolve: { alias: { '@': new URL('./apps/investor/src', import.meta.url).pathname } },
        test: {
          name: 'investor',
          include: ['apps/investor/src/**/*.test.ts'],
          environment: 'node',
        },
      },
      {
        // The investor portal's client forms in a DOM (happy-dom): what they do with `core`'s
        // answers, `core` and Next's router stood in for.
        resolve: { alias: { '@': new URL('./apps/investor/src', import.meta.url).pathname } },
        test: {
          name: 'investor-dom',
          include: ['apps/investor/src/**/*.dom.test.tsx'],
          environment: 'happy-dom',
        },
      },
      {
        // The places of Insee's official geographic code (#124): the communes and the countries.
        test: {
          name: 'places',
          include: ['packages/places/src/**/*.test.ts'],
          environment: 'node',
        },
      },
      {
        test: {
          name: 'structure',
          include: ['tests/structure/**/*.test.ts'],
          environment: 'node',
        },
      },
    ],
  },
})
