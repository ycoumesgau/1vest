# A subscription an LP started: its opportunity in Salesforce

Status: accepted (2026-12-07), by the Salesforce workstream (#376, lot 6 #573). Amends
`2026-12-01-salesforce-machine.md` (what `/changes` follows and `/links` accepts) and
`2026-12-01-salesforce-connector.md` (what the pull writes). The product is the owner's; the
technical shape is the workstream's (owner's standing rule of 30 November).

## Context

The owner, 7 December 2026: an LP may start an institutional subscription from the investor
portal (INV-60), although sales usually start one (BO-23, or an opportunity); « il faut juste
bien qu'il y ait le répondant côté commercial et côté Salesforce ». Until now Salesforce read only
the subscriptions it had started (an opportunity id); an LP's has none.

## Decision

- **What `core` follows.** An institutional subscription whose initiator is an investor user is
  followed as an opportunity's is, `startedBy: 'lp'`, with `opportunityId: null` until the
  connector writes it back. The initiator's audience is a fact the row already holds; it does
  not depend on a timeline row. BO-23's, opened by sales in the back office, stay out, as before.
- **What it carries.** Every change: `startedBy`, the client group (`coreId`, `salesforceId`,
  `legalName`), `shareClassId`, `currency`. An LP's only: `amount` (minor units) and `initiator`
  (the LP: person id, Salesforce id, names, the address masked as a signatory's). Salesforce's
  own subscriptions keep « no amount »: Salesforce holds it already.
- **What `/links` accepts.** For an LP's subscription, its opportunity, its client group's
  account and the LP's contact; never an id over another (409 `holds_another`).
- **The pull makes the opportunity** (`CoreLpOpportunity`, before the usual steps), for a change
  `startedBy: 'lp'` with a blank opportunity id and none found by `Core_Subscription_Id__c`:
  - the group's account, by `Core_Id__c` or the Salesforce id `core` holds; else made as a client
    group owned by the invented sales user. With no invented sales user in the org, nothing is
    made for it and `Last_Error__c` says so (rule 9: never the org's administrator); the next
    change of the subscription, or « Resynchroniser », makes it;
  - the LP's contact, by `Core_Id__c`, else made on the group;
  - the opportunity: record type « Souscription institutionnelle », owned by the account's
    owner (the sales user who answers for the group), the stage from the status (« Opportunity
    created » for one the table does not know), `CloseDate` three months ahead (a required
    field; three months is the usual time to a first closing), `Share_Class__c` (left empty for
    a class the restricted picklist does not know, rather than undo the batch and hold the
    cursor), `Amount`, `Invitee__c` the LP, `Core_Subscription_Id__c`, `Core_Reference__c`;
  - `Started_By_Lp__c` « Lancée par le LP », a read-only checkbox, so that sales tell it apart
    in their lists and reports;
  - a task for that owner, priority « High », due the same day: « Le LP a lancé une souscription
    depuis son espace : prendre contact » (custom labels, French and English). The LP is waiting
    for a call; the task is what Salesforce users act on.
- **Create, not link.** The connector does not look for an opportunity sales opened on the group
  but never started: which one would be a guess, and the brief's « relier » is met by writing the
  ids back.
- **Addresses.** The LP's names and masked address join the signatories' in the org (on CAN98,
  outside the EU): invented people and the demo mailbox's aliases only.
- **The sales side without Salesforce.** `core` notifies the group's sales user itself (the LP's
  « Souscrire », the branch after #898), so the commercial side hears of it with Salesforce down.

## How it is held

`apps/core/src/api/salesforce-routes.db.test.ts` (« a subscription an LP started »: the change
read, BO-23's left out, the links, the amount of Salesforce's own left out);
`CoreLpOpportunityTest` (the opportunity, its task and links; a replay; an unknown group; no
invented sales user; a Salesforce subscription without its opportunity never made).
