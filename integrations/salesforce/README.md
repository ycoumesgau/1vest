# Salesforce connector

Scenario S-C: an opportunity « Souscription institutionnelle » starts an institutional
subscription in the platform; the platform's stage, vehicle, signatories and beneficial owners
come back. The connector lives in Salesforce and calls `core`'s machine routes only
(`docs/adr/2026-12-01-salesforce-connector.md`; contract asked of `core`: #390).

## Commands (from this folder)

The Salesforce CLI (`@salesforce/cli`, tested with 2.159.7) on the `PATH`, or `SF_BIN`. The
org alias is `SF_ORG` (default `1vest`), signed in from `SF_AUTH_URL` when it is set
(read through stdin, never printed), or by `sf org login web --alias 1vest`.

| Command | What it does |
| --- | --- |
| `node scripts/check.mjs` | The checks: scripts' tests, generated picklist, then a validation deploy with every local Apex test (75 % coverage enforced). « NOT RUN » without an org; `--require-org` fails instead |
| `node scripts/generate.mjs` | Writes `Share_Class__c` from the seed's `funds.json` |
| `node scripts/deploy.mjs` | Stops a running pull, deploys with the local tests, assigns the permission set, starts the pull (`--no-start` to leave it off) |
| `node scripts/create-sales-user.mjs` | The invented sales user (rule 9), at the demo mailbox (`DEMO_MAILBOX`) |
| `node scripts/seed.mjs` | The seed's invented client groups and LP contacts, owned by that user (`DEMO_MAILBOX`) |
| `node scripts/set-contact-requests.mjs on\|off` | The pull's reading of INV-105's contact requests, which makes their cases; on only once core serves them (ADR « Contact requests ») |
| `node scripts/set-key.mjs` | The service key on the External Credential, from `SALESFORCE_SERVICE_KEY`, sent through stdin |

On a fresh Developer Edition: activate French and English in the Translation Workbench, then
`deploy.mjs`, `create-sales-user.mjs`, `seed.mjs`, `set-key.mjs`, and `deploy.mjs` once more to
give the new user the permission set.

## In the org

- Opportunity record type « Souscription institutionnelle », its stages (foundations 7.2) and its
  layout, with the actions « Lancer la souscription » and « Synchroniser ».
- `Core_Id__c` (external id) on Account and Contact; the vehicle is a child account of its group.
- `Core_Sync_State__c`: the pull's cursor, last run, last error.
- Stop the pull: anonymous Apex `CoreSyncScheduler.stop();`.
