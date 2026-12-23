# 1vest

**A working demonstration of a private-markets investment platform: three portals and a mobile app on one shared core, built by one person directing AI agents.**

**[Open the live demo](https://1vest.app)** · [Ecosystem](#the-ecosystem) · [How it was built](#how-it-was-built) · [Run it](#run-it)

![Home page of the 1vest demo: three spaces on the same data, with guided journeys](docs/images/hero.webp)

An adviser prepares a fund subscription for a client. The client completes the file and signs. The back office checks it, matches the payment and issues the units. Each works in their own application, on the same subscription, and sees where it stands.

1vest is a fictitious fund manager. Its funds, clients and figures are invented, and no real order or payment is ever made.

## Try it

The demo is open: no account, no password. It runs in French and English, with the language menu at the top right.

| If you want to see | Follow this guided journey | Time |
| --- | --- | --- |
| One subscription pass from adviser to client to back office | [Subscribe for an existing client](https://1vest.app/#parcours-J1) | 20 min |
| An institutional investor subscribe through an entity | [Subscribe as an institutional investor](https://1vest.app/#parcours-J7) | 15 min |
| What an investor sees day to day | [My portfolio and my documents](https://1vest.app/#parcours-X1) | 5 min |
| The AI assistant answer from a portfolio | [Ask Claire](https://1vest.app/#parcours-X2) | 5 min |
| Access rights and the audit trail | [Who sees what, and the trail](https://1vest.app/#parcours-X7) | 6 min |

There are 18 guided journeys in all. You can also skip the guide and enter as any of 12 people, from a retail investor to a compliance officer.

## Three portals, one subscription

![An investor's portfolio, an adviser's client list and the compliance queue](docs/images/three-portals.webp)

| Portal | Who uses it | What they do there |
| --- | --- | --- |
| [Investor](https://investor.1vest.app) | Retail investors, institutional (LP) teams | Open an account, subscribe, sign, follow a portfolio, read documents, ask for a redemption |
| [Partner](https://partner.1vest.app) | Wealth advisers and their firms | Manage clients and households, prepare subscriptions, keep files up to date, follow their fees |
| [Back office](https://bo.1vest.app) | Sales, middle office, compliance, administrators | Review files, screen names, match payments, issue units, run distributions and redemptions |

The mobile app opens the investor portal on iOS and Android, and adds Face ID and document scanning. It is not in the public stores.

## The ecosystem

The portals have no database access of their own. They call one shared core with the user's own session, and the core does the rest.

![Three portals call one shared core, which connects to real and simulated systems](docs/images/ecosystem.png)

Four choices shape the code. Each links to the record that explains it.

- **Rights come from the database, at every request.** The address of the portal never grants anything, and an [isolation test](apps/core/src/domain/access/isolation.db.test.ts) checks who can read what. [Decision](docs/adr/2026-11-25-auth-and-access.md)
- **There is one way to write.** A business change, its audit entry and its outgoing messages are saved in the same transaction. [Decision](docs/adr/2026-11-25-data-and-migrations.md)
- **The audit trail shows tampering.** Entries are append-only and chained by SHA-256, so an altered line breaks the chain. [Decision](docs/adr/2026-11-29-register.md)
- **The AI assistant has no special access.** It answers through tools that run under the user's rights, in writing or on video. [Decision](docs/adr/2026-12-01-video-assistant.md)

### What is real and what is simulated

| System | In the demo |
| --- | --- |
| Salesforce | Real connector, for a Developer Edition org: an opportunity starts an institutional subscription |
| Sanctions screening | Real, through OpenSanctions, with a daily cap |
| Company register | Real, through the French State's open API |
| E-mail | Real, but sent only to the demo's own mailbox or to the address a visitor signs up with |
| Phone notifications | Real delivery code, through Expo; it needs the mobile app |
| AI: document reading, dictation, assistant, video | Real services: Mistral and Gemini, with Runway, Deepgram and Cartesia for video |
| Bank transfers and direct debits | Simulated, with a dedicated IBAN for each order |
| Electronic signature | Simulated: it records who signed, when and how |
| Register of beneficial owners | Simulated |

## How it was built

I framed the product, directed the design and made the product decisions. AI agents (Claude) drew the screens, wrote the code and reviewed each other's work. The build ran from 24 November to 16 December 2026.

![The workflow: product decisions at every stage, agents looping on build and review](docs/images/workflow.png)

| Measure | Count |
| --- | --- |
| Screens specified, all tiers | 137 |
| Pull requests merged | 792 |
| Decision records | 131 |
| Test files | 1,262 |

Three habits did most of the work:

1. **Specify, then draw, then code.** The [product requirements](docs/prd/README.md) come first. A screen nobody has designed is not coded: it goes back to design.
2. **Review with fresh eyes.** [Three reviewer agents](.claude/agents) check conformity, risk and fidelity to the design. They read the lot with a fresh context, never the story of the session that wrote it.
3. **Write rules once, and test them.** [AGENTS.md](AGENTS.md) binds every session, and each rule names the check that enforces it or says that none does. The reusable part is public: [setup-for-coding](https://github.com/ycoumesgau/setup-for-coding).

Passing tests were not enough. The guided journeys had to be replayed on the live site about a dozen times before all 18 ran to the end.

This repository starts from a single commit. The pull requests and issues behind these figures are in a private repository, so some issue numbers in the documents lead nowhere here.

## Inside the repository

| Path | What it holds |
| --- | --- |
| `apps/core` | The domain, the API, the CMS and the only access to the database |
| `apps/investor`, `apps/partner`, `apps/backoffice` | The three portals |
| `packages/ui` | The design system as React components, with a gallery |
| `packages/portal`, `packages/i18n` | What the portals share, and every text in French and English |
| `mobile` | The iOS and Android app |
| `agents/video-assistant` | The worker behind the video assistant |
| `integrations/salesforce` | The Salesforce connector |
| `docs` | Product requirements, decision records, brand guide, measured pitfalls |

**Stack:** TypeScript, Next.js, React, Payload CMS, Postgres on Supabase, Drizzle, Expo, Vercel. The application's own database is in Paris.

**Where to start reading:** the [foundations](docs/prd/00-foundations.md) for the product, the [decision records](docs/adr/README.md) for the architecture, and [AGENTS.md](AGENTS.md) for the way of working.

## Run it

You need Node 22 and pnpm 10. The first check needs no database or secret.

```bash
pnpm install
node scripts/verify.mjs          # format, secrets, types, tests
node scripts/verify.mjs --full   # adds database tests, builds and accessibility
```

The full check needs a Postgres 17 server, given in `TEST_DATABASE_URL`, and Playwright's Chromium. To start the applications, `core` also needs its own settings: [`boot.ts`](apps/core/src/boot.ts) lists the ones it refuses to start without.

## Limits

- This is a demonstration, not a product: no offer, no advice, no real identity check.
- Accessibility is self-assessed as partially compliant with the French standard, RGAA 4.1, at 94% of the applicable criteria. It was not tested with a screen reader. [Assessment](docs/accessibility/rgaa-4.1-self-assessment.md)
- The AI assistant can be wrong, and gives no investment advice.

## Author

Yoann Coumes-Gauchet: [website](https://yoann.coumes-gauchet.fr/) · [LinkedIn](https://www.linkedin.com/in/ycoumesgau/)

The code is public to be read. No licence is granted for reuse.
