/**
 * BO-91 « Journal d'audit » for the accessibility test (#572, step 2a): what the stand-in of
 * `core` answers for the search of the timeline, six lines of six kinds and the staff of the
 * filter « Utilisateur ». People and ids of the audit; the shapes are the domain API's
 * (`apps/backoffice/src/lib/audit.ts`). The query is not read.
 */
export const AUDIT_READS = {
"audit": {
  "items": [
   { "id": "4c1d2e3f-5a6b-4c7d-8e9f-0a1b2c3d4e01", "occurredAt": "2026-11-12T08:22:00.000Z", "action": "file.approved", "kind": "decision", "source": "in_app", "actor": { "type": "user", "id": "user-staff-compliance", "name": "Isabelle Kerjean", "audience": "backoffice", "civility": "Mme", "firm": null, "roles": ["compliance"] }, "onBehalfOf": null, "subject": { "type": "investor_file", "id": "4c1d2e3f-5a6b-4c7d-8e9f-0a1b2c3d4e11", "reference": null, "name": "Henri Valcourt" }, "changes": [{ "field": "status", "from": "in_review", "to": "approved" }], "reason": null, "why": null, "evidence": null },
   { "id": "4c1d2e3f-5a6b-4c7d-8e9f-0a1b2c3d4e02", "occurredAt": "2026-11-12T08:05:00.000Z", "action": "payment.mismatch", "kind": "payment", "source": "system", "actor": { "type": "service", "service": "payment_bank" }, "onBehalfOf": null, "subject": { "type": "payment", "id": "4c1d2e3f-5a6b-4c7d-8e9f-0a1b2c3d4e12", "reference": "SOUS-590EFBDB", "name": "Jeanne Laborderie" }, "changes": [{ "field": "status", "from": "received", "to": "mismatch" }], "reason": null, "why": "payer", "evidence": null },
   { "id": "4c1d2e3f-5a6b-4c7d-8e9f-0a1b2c3d4e03", "occurredAt": "2026-11-11T15:40:00.000Z", "action": "subscription.taken_over", "kind": "change", "source": "in_app", "actor": { "type": "user", "id": "user-staff-middle-office", "name": "Sarah Benali", "audience": "backoffice", "civility": "Mme", "firm": null, "roles": ["middle_office"] }, "onBehalfOf": null, "subject": { "type": "subscription", "id": "95c2a137-6332-4490-a0bd-0c249932a021", "reference": "SOUS-590EFBDB", "name": "Jeanne Laborderie" }, "changes": [{ "field": "status", "from": "under_review", "to": "awaiting_investor" }], "reason": "Deux champs saisis par la conseillère restent à confirmer par la cliente.", "evidence": null },
   { "id": "4c1d2e3f-5a6b-4c7d-8e9f-0a1b2c3d4e04", "occurredAt": "2026-11-10T14:30:00.000Z", "action": "team.changed_by_house", "kind": "access", "source": "in_app", "actor": { "type": "user", "id": "user-staff-middle-office", "name": "Sarah Benali", "audience": "backoffice", "civility": "Mme", "firm": null, "roles": ["middle_office"] }, "onBehalfOf": null, "subject": { "type": "invitation", "id": "4c1d2e3f-5a6b-4c7d-8e9f-0a1b2c3d4e14", "reference": null, "name": "Hugo Castagné, Groupe Quercine" }, "changes": [{ "field": "role", "from": null, "to": "team_admin" }], "reason": "Le seul administrateur de l’équipe est absent jusqu’en janvier.", "evidence": { "id": "4c1d2e3f-5a6b-4c7d-8e9f-0a1b2c3d4e24", "title": "demande-groupe-quercine.pdf" } },
   { "id": "4c1d2e3f-5a6b-4c7d-8e9f-0a1b2c3d4e05", "occurredAt": "2026-11-09T16:03:00.000Z", "action": "file.block_saved", "kind": "on_behalf", "source": "in_app", "actor": { "type": "user", "id": "user-adviser", "name": "Lucie Montagnac", "audience": "partner", "civility": "Mme", "firm": "Ardéval Patrimoine", "roles": [] }, "onBehalfOf": { "id": "845c9315-e0c9-4e43-a084-9874f07ab426", "name": "Jeanne Laborderie" }, "subject": { "type": "investor_file", "id": "4c1d2e3f-5a6b-4c7d-8e9f-0a1b2c3d4e15", "reference": null, "name": "Jeanne Laborderie" }, "changes": [{ "field": "kind", "from": null, "to": "contact" }], "reason": null, "evidence": null },
   { "id": "4c1d2e3f-5a6b-4c7d-8e9f-0a1b2c3d4e06", "occurredAt": "2026-11-09T09:00:00.000Z", "action": "file.update_due", "kind": "change", "source": "system", "actor": { "type": "system" }, "onBehalfOf": null, "subject": { "type": "investor_file", "id": "4c1d2e3f-5a6b-4c7d-8e9f-0a1b2c3d4e16", "reference": null, "name": "Jeanne Laborderie" }, "changes": [{ "field": "status", "from": "approved", "to": "update_due" }], "reason": null, "evidence": null }
  ],
  "total": 6,
  "page": 1,
  "perPage": 25,
  "users": [
   { "id": "user-staff-admin", "name": "Camille Rochebrune", "disabled": false },
   { "id": "user-staff-sales", "name": "Grégoire Aubertin-Lesueur", "disabled": false },
   { "id": "user-staff-compliance", "name": "Isabelle Kerjean", "disabled": false },
   { "id": "user-staff-middle-office", "name": "Sarah Benali", "disabled": false }
  ]
 }
}
