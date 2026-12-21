# The interface texts in the CMS

Status: **accepted** (1 December 2026) by the core session of lot 3 (#143). The rule is the
owner's, foundations 2 [D]: « Every user-facing string is a key. Values live in the CMS in
French and English. » The form, the route and how the apps read it are a technical contract,
the session's under the owner's standing rule of 30 November; the coordinator saw no objection
the same day, the route kept to the replacements and behind the portals' key. It answers lot 0's
item « the CMS text collection »; E2 to E9's words
went to their templates (#371, `2026-11-26-email-delivery.md`). It amends the named anonymous list of `2026-11-25-auth-and-access.md`, and adds to `2026-11-26-domain-api.md`.

## Context

The texts are keys of `packages/i18n` (7,922 keys in each language on 1 December, the
e-mails' own words and the mailbox's labels among them), read by
`t(key, locale)`, a synchronous call made in some 226 files of the portals and `core`, 75 of
them client components. The builders edit content in Payload (schema `cms`); the e-mail
templates and the lexicon are there already. A sign-in page shows its texts before any session.

## Decision

- **A Payload collection `texts`**, one entry per key but the e-mails' own words (their
  templates are entries of `email-templates`: the sign-in's, E2 to E9's, #371; the seed carries
  a fitting replacement of such a key into the template it creates, and removes the entry, which
  would change nothing, only once that template exists in both languages; one not carried, as
  it did not fit, is named in the seed's log) and the mailbox's labels (#3):
  `key` (unique, fixed), `code` (the
  code's text, each language, read only) and `text` (the builder's replacement, each language,
  empty by default). Builders read and edit; nobody creates or deletes an entry, and the key and
  the code's text are not theirs to change. A replacement is refused unless it keeps the
  placeholders of the code's text, as many times (a call site may fill only the first of a
  name), each written `{{name}}` or, on the few screens that fill it by hand, `{in}`, with no
  other braces (`replacementFits`); emptied, the code's text stands again.
- **The seed writes the code into it** at each build (`cms/texts/ensure.ts`, called by
  `scripts/seed.ts`): every key the collection lacks, and the code's text of each language where
  it changed, never a replacement; in three statements and one transaction (some 16,000 rows; a
  call of the CMS per entry would take minutes). A key the code no longer has keeps its entry,
  which no screen reads. A replacement the code's text no longer fits (its placeholders
  changed) is dropped by `t()`: the seed's log names it, for a builder to write again.
- **`GET /v1/texts`**, open to an anonymous caller but answering only a portal's server
  (`PORTAL_KEY`), 404 to anyone else before the CMS is read: `{ texts: { fr: { key: text },
  en: { … } } }`, the replacements only. Each language gives its own: an English text not
  replaced is the code's English, never the French replacement.
- **`t()` reads a replacement first** (`setReplacements`, `packages/i18n`), else the code's
  text, and drops a replacement that does not fit, as the CMS refuses it. The set is replaced
  whole: a key left out is the code's again. It is held on `globalThis`: a Next server bundles
  `packages/i18n` once per layer (its start, its server components, the server pass of its
  client components), and every layer reads the one set the start loaded.
- **A portal's server** reads them at its start (`instrumentation.ts` of each app, three
  seconds at most), then again in the background when a text is read and the set is more than a
  minute old (`keepReplacements`): no page waits for it. `core` unreachable, the set in force
  stands, the code's at the start. `PortalBody` hands the same set to the page's client
  components (`ReplacedTexts`, set in the browser before they render), so a text reads the same
  in the server's HTML and once hydrated; the browser keeps that set until the next full load
  (a navigation inside the portal renders the root layout no more, so the browser's texts may
  be a minute older than the server's: no error, the next full load aligns them). A refresh
  landing between the two server passes of one page may give its HTML two sets; React then
  renders the client's text, a warning at most once a minute. A page's title is read at each
  render (`generateMetadata`).
- **`core`'s own texts** (its e-mails, its papers) read them from Payload, again each minute,
  from a route's first call (`keepTextsFresh`, `api/domain.ts`), never from an import: each
  e-mail waits for them when they are old before it is written (`deliver`, whichever run sends
  it). A paper does not wait: on a cold instance, the first paper of its first minute may carry
  the code's text where a builder replaced it (a paper is written within a request, and a wait
  there is the CMS's start, seconds; an e-mail is written after the response).
- **What stays here of the e-mails**: E1's words; the line under a notice's button that the
  space opens without the link; the adviser invitation's lines under its button, its log
  subject and a role's name; the footers and the notices' button, which E1, the summary and the
  introductions read (E2 to E9 hold their own copies, seeded from them).

## Reasons

- Only the replacements leave `core`: the code's texts are in every portal's build already, and
  a few edited keys are a small answer for a page's server to carry each minute.
- The code's text beside the replacement: a builder edits from what the screen says, and a
  change of the code shows on every key no one replaced.
- A synchronous `t()` kept: no call site changes, client components included.
- The portals' key, not a session: a signed-out page reads the same texts.
- The placeholders checked twice (CMS, then `t()`): a text without its `{{name}}` or with
  braces the code does not fill would reach the reader broken.

## Not decided here

- Versions of a replacement (foundations 2 lists versions in the CMS): no collection keeps them
  yet; `texts` neither. An overwritten replacement is lost.
- A text that is not a key (a fund's name, the lexicon) keeps its own source.
- The admin does not mark a replacement the code's text no longer fits; the seed's log does.

## How it is held

`apps/core/src/api/texts-route.db.test.ts`: every key written once, then only the code's
texts that changed, a replacement kept, the sign-in's keys left out, one that no longer fits
named, an e-mail template's key carried into it then removed; only the replacements read, each language its own,
emptied back to the code's; a replacement without the placeholders or with braces refused; no
entry created nor deleted by a builder, the key and the code's text fixed; the route to a portal's server only.
`apps/core/src/api/routes.test.ts`: the anonymous list, and 404 without the key before any
database. `apps/core/src/cms/anonymous.test.ts`: the collection among those served.
`apps/core/src/email/fresh-texts.test.ts`: an e-mail waits for them before it is written.
`packages/portal/src/texts.test.ts`: a replacement read in its language, dropped when it does
not fit (a placeholder twice, `{in}` dropped, a key held elsewhere), the set whole, one set for
every copy of the package; read again once old, kept
on a failure; from `core` with the key, three seconds at most.
`packages/portal/src/texts.dom.test.tsx`: the client components under `ReplacedTexts`.
`packages/portal/src/layouts.test.tsx`: the HTML, the title, and the set handed by `PortalBody`.
`packages/portal/src/instrumentation.test.ts`: each portal waits for them at its Node start.
