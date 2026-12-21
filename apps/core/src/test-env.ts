/**
 * The tests own the demo mailbox. A shell that exports `DEMO_MAILBOX` made the routes' mailbox
 * differ from the seed's test address, and code requests answered 429 (#593). Each test file
 * starts without it, as in CI; a test that needs it sets it with `vi.stubEnv`. Both core
 * projects load this file: `tests/structure/test-env.test.ts`.
 */
delete process.env.DEMO_MAILBOX
// No test reaches a paid provider: a key set in the shell (the platform's screening key) would
// send invented people's names to OpenSanctions and spend its credits, counted in the test
// database only (`files/live-screening.ts`).
delete process.env.OPENSANCTIONS_API_KEY
