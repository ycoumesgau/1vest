# 1vest Demo

A demonstration platform for subscribing to private-market funds: an investor portal with an
institutional mode, a partner portal for wealth advisers, a back office, and a mobile shell, on
one shared core. The fund manager, its funds and its clients are fictitious; no real order or
payment, and e-mails go only to the demo's own mailbox or to the address of an account a
visitor created.

- The working contract for every contributor, human or agent: [`AGENTS.md`](AGENTS.md).
- What the product must do: [`docs/prd/`](docs/prd/README.md).
- Decisions: [`docs/adr/`](docs/adr/README.md).

```bash
pnpm install
node scripts/verify.mjs          # before a push
node scripts/verify.mjs --full   # before a pull request
```
