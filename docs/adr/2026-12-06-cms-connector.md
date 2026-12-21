# The CMS connector: an MCP server for the editorial content, behind OAuth

Status: **accepted** (6 December 2026; the caps' two tools added on 8 December 2026). The owner chose, on 6 December, a connector a builder
adds once in Claude and authorizes with their CMS account, over an API key for Claude Code
alone, and accepted the plan below the same day. The tools, their limits and the journal are
the session's technical contract under the owner's standing rule of 30 November. It amends the
named anonymous list of `2026-11-25-auth-and-access.md`.

## Context

- The lexicon, the interface texts and the e-mail templates live in Payload (schema `cms`,
  `2026-11-30-lexicon.md`, `2026-12-01-interface-texts.md`, `2026-11-26-email-delivery.md`).
  The seed never overwrites an entry a builder edited, so a wording fixed in code does not reach
  a deployed entry: a builder has to paste it in the admin.
- A Claude client edits content through an MCP server. A custom connector of Claude's hosted
  apps authenticates with OAuth (PKCE S256, redirect `https://claude.ai/api/mcp/auth_callback`);
  Claude Code accepts a loopback redirect on any port.
- Payload's MCP plugin at 3.94.2 builds create, find, update and delete tools for each
  collection it is given, with an update by `where` that writes many documents in one call, and
  catches a tool's errors inside, out of reach of a journal. It authenticates with an API key
  stored in a collection of its own (`useAPIKey`). The setup playbook's content MCP sheet puts
  the plugin behind OAuth on extension points of Payload 4 (filtering the plugin's items, tools of one's own);
  upgrading Payload is its own pull request.

## Decision

- **An MCP server in `core`, at `/mcp`**, Streamable HTTP, stateless: `POST` only, one JSON
  answer per call, no stream from the server (`GET` and `DELETE` answer 405). Built with the
  MCP SDK (`@modelcontextprotocol/sdk`) on Payload's local API, not on Payload's plugin. It
  announces `tools.listChanged: false`.
- **A closed list of thirteen tools** (`mcp/tools.ts`): the lexicon (`list_glossary_entries`,
  `get_glossary_entry`, `update_glossary_entry` in one language, `create_glossary_entry` in
  both languages in one transaction), the interface texts (`search_interface_texts`, fifty at
  most; `update_interface_text`, one key in one language, empty gives the code's text back) and
  the e-mail templates (`list_email_templates`, `get_email_template`,
  `update_email_template` in one language), and the caps of the demo (`list_demo_caps`;
  `update_demo_cap`, one cap, a whole number or null for the code's value), added on 8 December
  2026 when the caps moved to the CMS (`2026-11-29-demo-guards.md`, « Every cap is set in the CMS only »),
  so that the owner sets them from Claude; and the app's store links (`list_app_links`;
  `update_app_link`, one platform, an address on its store's hosts or null), added on 14 December
  2026 with the investor portal's `/application` (#1107). No tool deletes, none writes more than one
  document, none reaches the accounts, the connections or the journal. A key or a slug is
  never changed. Adding a tool is a reviewed change, held by a test.
- **Every call acts as the builder who connected the client**, through Payload's local API with
  `overrideAccess: false` and `mcpCall` in its context: the collections' access and validation
  hold (the fixed key, a replacement that keeps its placeholders, a template the domain can
  send). A builder locked after failed sign-ins is refused, as the admin refuses them.
- **The server validates each call's input itself** (`tools/call` is its own handler), so a
  call its schema refuses is journaled like any other refusal. A call's writes and its journal
  line share one transaction: a write the journal cannot record is undone.
- **A second lock**: `builders`, `mcp-connections` and `mcp-journal` refuse any call carrying
  `mcpCall` (`builderOutsideMcp`, `cms/access.ts`), so a tool added by mistake does not open an
  account. A REST or admin caller cannot set the context.
- **Writes are live**, with no draft: these collections have none, and the portals read the
  value in place. The journal holds the value before, which is how a change is undone.
- **The journal** (`mcp-journal`, append only, read by builders in the admin, never by the
  connector): each consent given or refused, token issued, refreshed or refused, connection
  revoked (a reuse, or a deletion in the admin, with who deleted it), and each tool call,
  answered, refused or failed, with its target (`glossary/dpi/fr`), its input and, for a write,
  the fields it changed before and after, each cut to 2,000 characters. Never a token, a code or
  a hash. Not journaled, as they reach nothing: a call naming a tool outside the list, and a
  token request naming no client, malformed, or presenting a code or refresh token never issued
  (an anonymous caller cannot fill the journal).
- **Builders see each other's connections and the whole journal**, and may delete any
  connection, as they may already change or delete each other's accounts: one small team, and a
  connection cut by another is journaled with who cut it (decided by the session, not by the
  plan).
- **OAuth 2.1 in `core`**, after the playbook's content MCP sheet, reduced to builders:
  - two clients registered in code, no dynamic registration: `1vest-claude-ai`
    (callback `https://claude.ai/api/mcp/auth_callback`, compared byte for byte) and
    `1vest-claude-code` (loopback `http://localhost|127.0.0.1:<port>/callback`); both
    public, PKCE S256 only;
  - `GET /oauth/authorize` sends the browser to the consent screen of the admin
    (`/admin/oauth/consent`), which requires the builder's session, validates the request
    before showing anything (an invalid request is shown as refused and redirects nowhere), and
    signs a ten-minute consent ticket bound to the builder; `POST /oauth/authorize` takes the
    ticket and the builder's session;
  - an authorization code of 60 seconds, stored hashed, used once (a unique constraint; a second
    exchange revokes the connection the first opened);
  - access tokens: ES256 JWTs of one hour, `typ` `at+jwt`, audience `<CORE_URL>/mcp`, naming the
    builder and the connection; refresh tokens of 256 random bits, stored hashed, rotated at
    each use by a compare and set (two exchanges of one token at once count as a reuse), a reused one
    revoking the whole connection; a connection unused 30 days ends;
  - every call to `/mcp` reads the connection and the builder again: a builder who deletes a
    connection in the admin (« Claude connections ») cuts its client at once;
  - discovery: `/.well-known/oauth-authorization-server` (RFC 8414) and
    `/.well-known/oauth-protected-resource/mcp` (RFC 9728); a call without a valid token gets
    401 with the `WWW-Authenticate` challenge naming that document.
- **Configuration from the environment only**: the issuer is `CORE_URL` (a bare `https`
  origin), never a request header; `MCP_OAUTH_SIGNING_KEY` is a private P-256 JWK with a `kid`,
  set on Vercel, `core`, production, sensitive. `ENABLE_MCP=true` opens the connector; absent,
  false, or any value missing or malformed, every route of the connector answers 503 and `core`
  still starts. Switching it off is the kill switch.
- **Bodies are bounded**, counted in bytes as they arrive: 64 KB on `/mcp`, 8 KB on
  `/oauth/token` and `POST /oauth/authorize`.
- **The consent screen** speaks French unless the browser asks for English first; its words stay
  in the code, out of the CMS texts the connector edits. It is coded without a prototype, under
  the plan accepted on 6 December.
- **Anonymous routes added to the named list**: `/oauth/token` (the code or the refresh token
  proves), `GET /oauth/authorize` (a redirect), the two discovery documents, and `POST /mcp`,
  which answers nothing without the connector's bearer token (`GET` and `DELETE` answer 405).

## Reasons

- OAuth rather than an API key: the connector works on every Claude surface a builder uses,
  every session of the account included, with consent, revocation from the admin and no
  secret held by a session. The cost is some 1,600 lines of security code, after the
  playbook's content MCP sheet, with their tests.
- A server of our own rather than Payload's 3.94.2 plugin: a closed list by construction, one
  document per write, every outcome journaled, and no API-key collection whose keys would open
  Payload's REST API to every collection. Its generic tools would have to be overridden one by
  one; at Payload 4 the plugin offers the hooks this needs.
- Live writes: a draft needs versions on three collections and a publishing step the portals'
  reads do not know; the journal's before value undoes a change.
- The builder's own access, not an account of the connector: the journal names a person, and
  no right exists that the admin does not give.

## Not decided here

- Media, the seed's data and the domain's tables: out of the connector. A tool for them is a
  new decision.
- Which tools a session may call without asking the owner each time: the project's agents'
  rules, not this file.
- Moving to Payload's plugin at Payload 4: with that upgrade, if it then expresses the closed
  list and the journal.
- Known limits, accepted for a demonstration's few builders: a consent ticket can mint more than
  one code within its ten minutes; used codes are not purged; a connection has no end but its
  30 idle days; past 100 rotations, an old token returning is unknown rather than a reuse; a
  used code or a revoked connection's token, replayed, adds a refused line each time (only who
  once held one can). No `frame-ancestors` is set: the builders' `SameSite=Strict` cookie keeps
  the consent out of a foreign frame, and makes a builder arriving from claude.ai sign in again.
  Anyone can start a flow with the shared claude.ai client and send a builder the link: the
  consent screen names the client and where the code goes.

## How it is held

- `apps/core/src/mcp/oauth/oauth.test.ts`: the configuration closed unless complete; the
  authorization request (registered clients, loopback ports, PKCE S256, resource); tokens (an
  expired one, another key, another audience or issuer, HS256, another `typ`, a consent ticket
  in place of a token); codes and refresh tokens (expiry, client, redirect, verifier, resource,
  rotation, reuse, a guess told nothing).
- `apps/core/src/mcp/routes.test.ts`: the routes of `core` outside `/v1` and Payload's are
  exactly the connector's; 503 while it is off; the authorize redirect, the `Origin` check, the
  body caps in bytes, the discovery document's paths; the consent screen's language and keys.
- `apps/core/src/mcp/connector.db.test.ts` (full level): 503 when switched off; the challenge
  without a token or with a forged one; the list of tools pinned; an edit of one language,
  live, journaled with its before and after; a write the collection refuses changes nothing
  and is journaled with its error; an unknown entry refused and journaled; the second lock on
  accounts, connections and journal; refresh rotation and reuse; a code taken once; a
  connection deleted in the admin cutting its client; a ticket of another builder refused;
  the journal naming the builder who consented; every Payload call of every tool carrying the
  builder, `overrideAccess: false` and `mcpCall`; an input its schema refuses, journaled; two
  simultaneous refreshes; guesses not journaled; a locked builder; a deletion journaled; a
  non-builder's consent; a body over 64 KB, announced or streamed; a write undone when its
  journal line fails; a journal cut inside an emoji; an entry in both languages or neither; the
  consent and token lines; who cut whose connection; no token for a locked builder.
- `apps/core/src/cms/anonymous.test.ts`: the three new collections refuse an anonymous caller.
