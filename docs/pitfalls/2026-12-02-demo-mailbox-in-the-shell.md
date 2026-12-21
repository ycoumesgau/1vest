# A `DEMO_MAILBOX` in the shell turns `core-db`'s code requests into 429

Measured on 2026-12-02 in a cloud session whose shell sets `DEMO_MAILBOX`: four files of
`core-db` (`signIn.db.test.ts`, `devices-routes.db.test.ts`, `backoffice-rights.db.test.ts`,
`scenario-sa.db.test.ts`) failed with `code refused: 429`, eight tests, the same on a rerun. With
the variable unset (`env -u DEMO_MAILBOX`), the same files passed; CI, which does not set it, was
green on the same commit of `main`. The routes read `process.env.DEMO_MAILBOX`, and the tests'
own mailbox then differs from the one the routes use.

**Conduct:** run `node scripts/verify.mjs --full` with `env -u DEMO_MAILBOX` when the shell sets
it; a 429 on a code request in `core-db` is checked against it before anything else.
