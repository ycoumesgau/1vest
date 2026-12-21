# The CMS's changes in the register

Status: **accepted** (14 December 2026). The owner decided the scope on a card of issue #152:
the chain covers the CMS's changes, one entry per change (who, which collection, which
document); not the e-mail deliveries, nor the outbox rows a checkpoint deletes. The shape of the
entry and its hook are the session's technical contract. It amends
`2026-11-29-register.md`, whose list of what is not covered it closes.

## Context

The register is `timeline_event`, chained by SHA-256 by a trigger (`2026-11-29-register.md`).
Payload writes its own tables in schema `cms` (`2026-11-25-stack-and-hosting.md`), through the
admin and the CMS connector (`2026-12-06-cms-connector.md`): a text, an entry of the lexicon, an
e-mail template, a cap of the demo or a builder's account changed there left no entry in the
chain. Both schemas are in one database, reached with the same role.

## Decision

- **One entry per change a builder makes** to a document of the CMS, in the admin or through
  the connector: created, updated or deleted. Carried by the texts, the lexicon, the e-mail
  templates, the demo's caps, the app's store links and the builders' accounts (`registerHooks`, `cms/register.ts`).
  The connector's own collections (connections, codes, journal) keep its journal.
- **In the CMS's transaction.** Payload opens one for every operation; the hook writes the
  entry through it (`domain/register/cms.ts`, `recordCmsChange`), so a change the register
  cannot record is undone, and an operation outside a transaction is refused. The chain's lock
  is taken when the operation starts (`beforeOperation`), before Payload writes the document's
  row, as every writer of the timeline takes it first (`lock.ts`).
- **The entry.** Action `cms.created`, `cms.updated` or `cms.deleted`. Subject `cms_document`;
  its id is a UUID derived from the collection and the document's number (SHA-256, laid out as
  version 8), so one document's changes share one subject. No user of the domain acts: actor
  kind `cms`, source `in_app`, no holder, staff only. `after` names the collection, the
  document's number and key, the language written, the builder by their number in the CMS,
  whether the admin or the connector made it, the fields that changed, and their new values;
  `before` their old values. A value longer than 2,000 characters is cut, as the connector's
  journal cuts its inputs. No column is added: the written form stays 1.
- **An account's fields are named, their values never kept**, and a builder is named by number,
  never by address: the export reaches the demo's administrator profile, which opens in one
  click, and an address, a password's hash or a session is not the register's.
- **What changed** is read on the fields the document shows, related documents compared by id
  whatever the depth of the read; a new password is named (`password`) from the update asked,
  since no document shows its hash. The language is named for a localized collection only, whose
  document is read again without fallback in the operation's transaction: Payload may return it
  with the French filling an English field left empty, a change nobody made.
- **Not recorded**: the build's loaders and the first account, which act for no builder, a
  builder's read, and a save that changed nothing. Payload's own writes outside an operation (a
  sign-in, a failed attempt, a session, an account unlocked, a password reset by its link)
  bypass the hooks.
- **E-mail deliveries and a checkpoint's outbox rows stay out** (owner): a delivery is the
  system's own retry, covered by the action that queued it; a checkpoint closes and archives
  the chain, which names every action that queued those rows.
- **BO-91** names each action, as it names every code `core` writes
  (`tests/structure/audit-actions.test.ts`): « Contenu créé / modifié / supprimé dans le CMS »;
  the actor a service by its own name, « CMS », over « Automatique » (D3 v170, state 10), the
  subject « Autre » with its collection and key as its reference. Its `before` and `after` stay
  off the screen, as for every line; the export holds them.
- **One entry per Payload operation.** A connector call that writes both languages of a new
  lexicon entry (`create_glossary_entry`) is two operations, so two entries: `cms.created` in
  French, `cms.updated` in English.

## Reasons

- The CMS's transaction rather than a transaction of the domain beside it: two transactions
  could commit one and not the other, and a change would then be missing from the chain.
- The lock at the start of the operation: the hook alone would take it after the document's
  row is locked, the order the register's ADR rules out.
- An actor kind rather than a user: builders are the CMS's accounts, not the domain's, and
  `actor_user_id` names a user of the domain.

## How it is held

`apps/core/src/cms/register.db.test.ts`: nothing for the loaders or a save that changed nothing;
a change in the admin and through the connector, with what changed; the change undone when its
entry is refused; no table written while the CMS waits on the chain's lock (update, create, delete); an
English save beside a French text; an
account's fields without their values; the line in BO-91; the chain intact; every collection
of `payload.config.ts` but the connector's carries the hooks. `mcp/connector.db.test.ts`: a
tool's write recorded in the same transaction as its journal line.
`apps/backoffice/src/lib/audit.test.ts`: the actor's and the subject's words.

## Not covered

- A document's content is not kept whole: a long value is cut, and the CMS keeps no version
  history.
- The hook reaches Payload's transaction through its Postgres adapter's `sessions`, an internal
  of `@payloadcms/drizzle` at the pinned 3.94.2: an upgrade of Payload is its own tested change
  (`2026-11-25-dependencies.md`), and the tests above fail if the internal moves.
- The chain's lock is held from the start of a CMS operation to its commit: a template's
  check, a password's hashing and the connector's journal line run under it, and the domain's
  writers wait meanwhile. Contention, no deadlock: no transaction of the domain locks a row of
  `cms`.
- Tried on a local Postgres 16, not on Supabase's transaction pooler.
- A raw SQL write to schema `cms` bypasses Payload and its hooks, as a raw write bypassed the
  domain's services before the trigger (issue #125).
