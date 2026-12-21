/**
 * The back office's reads for the accessibility test (issue #138): what the stand-in of `core`
 * (`scripts/accessibility-core.mjs`) answers for the queues, a subscription, a file under review
 * with a possible match, payments, a centralisation's preview and the demonstration, so that each
 * screen is audited drawn, not empty. People and ids of the audit (no name, birth
 * date or id of the seed), on the published data of one fund; the shapes are the domain API's (`apps/backoffice/src/lib/core.ts`).
 * A read not listed answers 404, as `core` does for a read it does not serve yet.
 */

import { ATTRIBUTION_READS } from './accessibility-backoffice-attributions.mjs'
import { AUDIT_READS } from './accessibility-backoffice-audit.mjs'
import { INTEGRATION_READS } from './accessibility-backoffice-integrations.mjs'
import { ENTITY_RECORD_READS, ENTITY_RECORDS } from './accessibility-backoffice-entity-record.mjs'
import { LP_INVITATION_READS } from './accessibility-backoffice-lp-invitations.mjs'
import { EVENT_ID, EVENT_READS } from './accessibility-backoffice-events.mjs'
import { FIRM_ID, FIRM_READS, ORDERS_FIRM_ID } from './accessibility-backoffice-firms.mjs'
import { withDocumentReads } from './accessibility-backoffice-documents.mjs'
import { withFundReads } from './accessibility-backoffice-funds.mjs'
import { REDEMPTION_LIQUIDITY, REDEMPTION_READS } from './accessibility-backoffice-redemptions.mjs'
import { ENTITY_DRAFT_ID, ENTITY_FILE_ID, withRegisterReads } from './accessibility-backoffice-registers.mjs'
import { OWNERSHIP_RECORDS, withOwnershipReads } from './accessibility-backoffice-ownership.mjs'
import { POWERS_RECORDS, withPowersReads } from './accessibility-backoffice-powers.mjs'
import { REVIEW_READS } from './accessibility-backoffice-reviews.mjs'
import { SCREENING_READS } from './accessibility-backoffice-screening.mjs'
import { STEERING_READS } from './accessibility-backoffice-steering.mjs'
import { ESCALATED_FILE_ID, withRiskReads } from './accessibility-backoffice-risk.mjs'
import { DECLARED_FILE_ID, UPDATE_FILE_ID, withUpdateReads } from './accessibility-backoffice-update.mjs'
import { GROUP_ID, withGroupReads } from './accessibility-backoffice-groups.mjs'

/** The id each dynamic route of the back office is audited with. */
export const BACKOFFICE_IDS = {
  '/souscriptions/[id]': '95c2a137-6332-4490-a0bd-0c249932a021',
  '/conformite/dossiers/[id]': '1e49d390-01e7-4071-aaf3-4c033aede325',
  '/investisseurs/[id]': '845c9315-e0c9-4e43-a084-9874f07ab426',
  '/conformite/correspondances/[id]': 'e55a8ac6-c545-4780-a25e-50469d552925?dossier=1e49d390-01e7-4071-aaf3-4c033aede325',
  '/mises-en-relation/[id]': '7b1e0c55-2f3a-4d6e-9a41-5c8d2e7f0b13',
  '/demandes-de-contact/[id]': '3f6d2b81-9c4e-4a57-b0d2-6e8f1a7c5d94',
  '/partenaires/retrocessions/[id]': 'e3b7c1d4-5a6f-4b8e-9c0d-1f2a3b4c5d61',
  // BO-63 (#437, step 2), audited bare and in its two panels (`AUDIT_STATES`).
  '/fonds/[id]/participations': '9d675f72-3fec-49c4-a04c-f4195305cee5',
  // BO-63's import (#437, step 2c), at its step « Vérifier et garder », the one the read holds.
  '/fonds/[id]/participations/import': '9d675f72-3fec-49c4-a04c-f4195305cee5',
  '/operations/echeances/[id]': EVENT_ID,
  // BO-61 and BO-62 (#572): the fund's sheet, its redemptions and video, its values.
  '/fonds/[id]': '9d675f72-3fec-49c4-a04c-f4195305cee5',
  // BO-51 (#572, step 3a): the firm's record, « Convention et taux ».
  '/partenaires/[id]': FIRM_ID,
  // BO-51 (#572, step 3f): its tabs; « Souscriptions » on the firm of the stand-in's order.
  '/partenaires/[id]/convention': FIRM_ID,
  '/partenaires/[id]/conseillers': FIRM_ID,
  '/partenaires/[id]/clients': FIRM_ID,
  '/partenaires/[id]/souscriptions': ORDERS_FIRM_ID,
  '/partenaires/[id]/remuneration': FIRM_ID,
  // BO-51 (#572, step 3e): « Historique ».
  '/partenaires/[id]/historique': FIRM_ID,
  // BO-42 reduced to « 3. Registres » (lot 6): an entity's file with open points.
  '/conformite/entites/[id]': ENTITY_FILE_ID,
  // BO-32 and BO-34 (lot 6): a client group's record, its graph, « Qui voit quoi », an access.
  '/investisseurs/groupes/[id]': GROUP_ID,
}

/**
 * The other records a dynamic route is audited on, beside its own id: BO-41 on an update the
 * holder sent (#574, D3 v172 `BO-41-mise-a-jour`).
 */
export const BACKOFFICE_RECORDS = {
  // BO-41's decision tab (#574, D3 v150, v181, v185): first review, update, and escalated.
  '/conformite/dossiers/[id]': [
    UPDATE_FILE_ID,
    '1e49d390-01e7-4071-aaf3-4c033aede325?onglet=decision',
    `${UPDATE_FILE_ID}?onglet=decision`,
    `${ESCALATED_FILE_ID}?onglet=decision`,
    // BO-41 on a new country declared and not sent (D3 v196 state 1).
    DECLARED_FILE_ID,
  ],
  // BO-42 « 3. Registres » before the sending (lot 6, D3 v187 state 2).
  // BO-42 blocks 1 and 2's panels (D3 v210).
  '/conformite/entites/[id]': [ENTITY_DRAFT_ID, ...OWNERSHIP_RECORDS, ...POWERS_RECORDS],
  // BO-33 « Fiche entité » (lot 6, D3 v92, v226): a group's entity, a household's.
  '/investisseurs/[id]': ENTITY_RECORDS,
}

/** BO-94 « Conformité »'s texts as the seed holds them (`apps/core/src/domain/files/refusal-texts.ts`). */
const REFUSAL_TEXTS = {
 illegible: { fr: "Ce document n’est pas lisible. Merci d’en déposer une version nette, en entier.", en: "This document is not legible. Please upload a clear copy of the whole document." },
 incomplete: { fr: "Il manque une partie de ce document. Merci de le déposer en entier.", en: "Part of this document is missing. Please upload the whole document." },
 expired: { fr: "Ce document n’est plus valide. Merci d’en déposer un en cours de validité.", en: "This document is no longer valid. Please upload one that is still valid." },
 too_old: { fr: "Ce document est trop ancien. Merci d’en déposer un plus récent.", en: "This document is too old. Please upload a more recent one." },
 wrong_person: { fr: "Ce document n’est pas à votre nom. Merci d’en déposer un à votre nom.", en: "This document is not in your name. Please upload one in your name." },
 declaration_mismatch: { fr: "Ce document ne correspond pas à votre déclaration. Merci de vérifier votre déclaration ou de déposer un autre document.", en: "This document does not match what you declared. Please check your declaration or upload another document." },
 wrong_type: { fr: "Ce n’est pas le document attendu. Merci de déposer le document demandé.", en: "This is not the document expected. Please upload the document requested." },
}
const SHAREABLE = [
 { label: "Dossier incomplet", fr: "Votre dossier est resté incomplet malgré nos demandes. Vous pouvez en ouvrir un nouveau à tout moment.", en: "Your file remained incomplete despite our requests. You can open a new one at any time." },
 { label: "Identité non vérifiée", fr: "Nous n’avons pas pu vérifier votre identité avec les pièces déposées. Vous pouvez ouvrir un nouveau dossier avec d’autres pièces.", en: "We could not verify your identity with the documents uploaded. You can open a new file with other documents." },
 { label: "Résidence hors du périmètre", fr: "Nous ne pouvons pas ouvrir de dossier pour une personne qui réside dans ce pays.", en: "We cannot open a file for a person who lives in this country." },
]

const READS = {
 ...EVENT_READS,
 ...AUDIT_READS,
 ...REDEMPTION_READS,
 ...ATTRIBUTION_READS,
 ...REVIEW_READS,
 ...SCREENING_READS,
 ...FIRM_READS,
 ...STEERING_READS,
 ...INTEGRATION_READS,
 ...ENTITY_RECORD_READS,
 ...LP_INVITATION_READS,
 "parameters": [
  {
   "key": "work.task_delays",
   "value": {
    "check_subscription": { "role": "middle_office", "delay": 4, "alert": 1 },
    "payment_mismatch": { "role": "middle_office", "delay": 2, "alert": 1 },
    "review_file": { "role": "compliance", "delay": 4, "alert": 1 },
    "screening_hit": { "role": "compliance", "delay": 4, "alert": 1 },
    "second_look": { "role": "compliance", "delay": 2, "alert": 0 },
    "invite": { "role": "sales", "delay": 2, "alert": 1 },
    "adviser_request": { "role": "sales", "delay": 2, "alert": 1 }
   },
   "updatedAt": "2026-11-02T10:00:00.000Z",
   "updatedBy": null
  },
  {
   "key": "compliance.risk_grid",
   "value": {
    "pep": "enhanced",
    "screening": "enhanced_escalation",
    "country": "enhanced",
    "sector": "one_up",
    "payer_amount": "one_up",
    "entity_chain": "one_up",
    "regulated": "simplified"
   },
   "updatedAt": "2026-11-02T10:00:00.000Z",
   "updatedBy": null
  },
  {
   "key": "compliance.review_period_years",
   "value": { "enhanced": 1, "standard": 3, "simplified": 5 },
   "updatedAt": "2026-11-02T10:00:00.000Z",
   "updatedBy": null
  },
  { "key": "compliance.rescreen_days", "value": 30, "updatedAt": "2026-11-02T10:00:00.000Z", "updatedBy": null },
  {
   "key": "compliance.countries_at_risk",
   "value": ["AF", "DZ", "AO", "BO", "VG", "CM", "CI", "CD", "HT", "KE", "LA", "LB", "MC", "MM", "NA", "NP", "SS", "SY", "TT", "VU", "VE", "VN", "YE", "IR", "KP", "RU"],
   "updatedAt": "2026-11-02T10:00:00.000Z",
   "updatedBy": null
  },
  {
   "key": "compliance.sectors",
   "value": {
    "codes": ["naf_a", "naf_b", "naf_c", "naf_d", "naf_e", "naf_f", "naf_g", "naf_h", "naf_i", "naf_j", "naf_k", "naf_l", "naf_m", "naf_n", "naf_o", "naf_p", "naf_q", "naf_r", "naf_s", "naf_t", "naf_u", "art_antiques", "precious_metals", "gambling", "weapons", "crypto_assets"],
    "atRisk": ["art_antiques", "precious_metals", "gambling", "weapons", "crypto_assets"]
   },
   "updatedAt": "2026-11-02T10:00:00.000Z",
   "updatedBy": null
  },
  { "key": "compliance.refusal_texts", "value": REFUSAL_TEXTS, "updatedAt": "2026-11-02T10:00:00.000Z", "updatedBy": null },
  { "key": "compliance.shareable_reasons", "value": SHAREABLE, "updatedAt": "2026-11-02T10:00:00.000Z", "updatedBy": null },
  { "key": "file.proof_max_months", "value": 3, "updatedAt": "2026-11-02T10:00:00.000Z", "updatedBy": null },
  { "key": "file.id_card_extension", "value": true, "updatedAt": "2026-11-02T10:00:00.000Z", "updatedBy": null },
  {
   "key": "file.piece_validity",
   "value": {
    "homeInsuranceMonths": 3,
    "registerExtractMonths": 3,
    "reasons": { "bills": "too_old", "home_insurance": "too_old", "tax_notice": "too_old", "identity": "expired", "company_register_extract": "too_old" }
   },
   "updatedAt": "2026-11-02T10:00:00.000Z",
   "updatedBy": null
  },
  // BO-94 « Rémunération » (#572, step 3d, D3 v202): the spot-check's three settings.
  {
   "key": "remuneration.spot_check",
   "value": { "draw": 3, "defaultDays": 14, "horizonDays": 60 },
   "updatedAt": "2026-11-02T10:00:00.000Z",
   "updatedBy": null
  }
 ],
 "parameters/remuneration.spot_check/history": [
  {
   "before": { "draw": 3, "defaultDays": 14, "horizonDays": 60 },
   "after": { "draw": 4, "defaultDays": 14, "horizonDays": 60 },
   "by": { "id": "a7c0a1e2-0000-4000-8000-000000000004", "name": "Isabelle Kerjean" },
   "at": "2026-12-07T09:00:00.000Z"
  }
 ],
 // BO-94's second part (#574): a reason's text changed, then the reads of a refusal's texts.
 "parameters/compliance.refusal_texts/history": [
  {
   "before": { ...REFUSAL_TEXTS, too_old: { fr: "Ce document date de plus de trois mois.", en: "This document is over three months old." } },
   "after": REFUSAL_TEXTS,
   "by": { "id": "a7c0a1e2-0000-4000-8000-000000000004", "name": "Isabelle Kerjean" },
   "at": "2026-12-07T09:00:00.000Z"
  }
 ],
 "parameters/compliance.shareable_reasons/history": [],
 "parameters/file.proof_max_months/history": [],
 "parameters/file.piece_validity/history": [],
 "refusal-texts": {
  "locale": "fr",
  "pieces": Object.fromEntries(Object.entries(REFUSAL_TEXTS).map(([k, v]) => [k, v.fr])),
  "shareable": SHAREABLE.map((r) => ({ label: r.label, text: r.fr }))
 },
 "parameters/compliance.countries_at_risk/history": [
  {
   "before": ["AF", "DZ", "AO", "BO", "VG", "CM", "CI", "CD", "HT", "KE", "LA", "LB", "MC", "MM", "NA", "NP", "SS", "SY", "TT", "VU", "VE", "VN", "YE", "IR", "KP", "RU", "ML"],
   "after": ["AF", "DZ", "AO", "BO", "VG", "CM", "CI", "CD", "HT", "KE", "LA", "LB", "MC", "MM", "NA", "NP", "SS", "SY", "TT", "VU", "VE", "VN", "YE", "IR", "KP", "RU"],
   "by": { "id": "a7c0a1e2-0000-4000-8000-000000000004", "name": "Isabelle Kerjean" },
   "at": "2026-12-06T16:20:00.000Z"
  }
 ],
 "parameters/compliance.sectors/history": [],
 "parameters/compliance.risk_grid/history": [
  {
   "before": { "country": "one_up" },
   "after": { "country": "enhanced" },
   "by": { "id": "a7c0a1e2-0000-4000-8000-000000000004", "name": "Isabelle Kerjean" },
   "at": "2026-12-07T10:00:00.000Z"
  }
 ],
 "parameters/work.task_delays/history": [
  {
   "before": { "second_look": { "role": "compliance", "delay": 2, "alert": 1 } },
   "after": { "second_look": { "role": "compliance", "delay": 2, "alert": 0 } },
   "by": { "id": "a7c0a1e2-0000-4000-8000-000000000001", "name": "Camille Rochebrune" },
   "at": "2026-11-02T10:00:00.000Z"
  }
 ],
 "tasks/3f6d2b81-9c4e-4a57-b0d2-6e8f1a7c5d94": {
  "id": "3f6d2b81-9c4e-4a57-b0d2-6e8f1a7c5d94",
  "kind": "assisted_contact",
  "status": "open",
  "holderId": "845c9315-e0c9-4e43-a084-9874f07ab426",
  "createdAt": "2026-11-30T09:12:00.000Z",
  "doneAt": null,
  "doneBy": null,
  "note": null,
  "request": {
   "lineId": "c27e5f90-4b1a-4d3c-8e6f-2a9b7d1c0e53",
   "case": "joint",
   "channel": "phone",
   "message": "Je souhaite être rappelée en fin de matinée.",
   "requestedAt": "2026-11-30T09:12:00.000Z",
   "phone": "•••42"
  },
  "told": {
   "kind": "referent",
   "referent": { "id": "24054480-2fd7-4672-a51b-437e7fe52dc3", "name": "Paul Verdier", "gender": "male" },
   "firm": { "id": "b41a5d92-6622-404f-a886-3fa791071879", "name": "Ardéval Patrimoine" }
  }
 },
 "adviser-requests/7b1e0c55-2f3a-4d6e-9a41-5c8d2e7f0b13": {
  "id": "7b1e0c55-2f3a-4d6e-9a41-5c8d2e7f0b13",
  "status": "requested",
  "requestedAt": "2026-11-29T07:52:00.000Z",
  "dueAt": "2026-12-01T17:00:00.000Z",
  "holder": { "id": "845c9315-e0c9-4e43-a084-9874f07ab426", "name": "Jeanne Laborderie", "firstName": "Jeanne", "email": null, "gender": "female" },
  "fund": null,
  "shareClass": null,
  "firms": [
   { "id": "b41a5d92-6622-404f-a886-3fa791071879", "name": "Ardéval Patrimoine", "city": "Nantes", "clientCount": 12, "agreementSince": "2025-02-03", "advisers": [{ "id": "24054480-2fd7-4672-a51b-437e7fe52dc3", "name": "Paul Verdier" }] },
   { "id": "1562f04b-1101-4949-8d2b-475192d35326", "name": "Corvelle Gestion Privée", "city": "Rennes", "clientCount": 7, "agreementSince": "2025-06-16", "advisers": [{ "id": "f85ce4c8-682b-439a-8904-75f8d649d0e8", "name": "Hugo Tavernier" }] }
  ],
  "directSubscriptions": [],
  "proposal": null,
  "closure": null,
  "timeline": [{ "kind": "requested", "at": "2026-11-29T07:52:00.000Z", "by": null }]
 },
 "tasks": [
  {
   "id": "3c4dac53-15e1-4395-ac4c-d194bbcca871",
   "kind": "screening_hit",
   "subscriptionId": null,
   "investorFileId": "1e49d390-01e7-4071-aaf3-4c033aede325",
   "paymentId": null,
   "role": "compliance",
   "adviserFirmId": null,
   "assigneeUserId": null,
   "dueAt": null,
   "status": "open",
   "doneBy": null,
   "doneAt": null,
   "createdAt": "2026-11-29T13:52:02.384Z"
  }
 ],
 "subscriptions": {
  "items": [
   {
    "id": "95c2a137-6332-4490-a0bd-0c249932a021",
    "reference": "SOUS-590EFBDB",
    "holderId": "845c9315-e0c9-4e43-a084-9874f07ab426",
    "clientGroupId": null,
    "fundId": "9d675f72-3fec-49c4-a04c-f4195305cee5",
    "shareClassId": "1d0f69f3-89f9-41f6-a43f-5ed6931fb23a",
    "channel": "advised",
    "amount": 2000000,
    "currency": "EUR",
    "entryFeeBp": 200,
    "holdingForm": "pure_registered",
    "custodian": null,
    "kidOpenedVersion": "2026-02",
    "kidOpenedAt": "2026-11-29T13:52:02.384Z",
    "status": "under_review",
    "ownerRole": "request_addressee",
    "ownerUserId": "24054480-2fd7-4672-a51b-437e7fe52dc3",
    "initiatorUserId": "24054480-2fd7-4672-a51b-437e7fe52dc3",
    "adviserFirmId": "b41a5d92-6622-404f-a886-3fa791071879",
    "adviserUserId": "24054480-2fd7-4672-a51b-437e7fe52dc3",
    "declarationsAccepted": [
     {
      "key": "risks",
      "userId": "a0688273-a130-41c7-a703-6298e54f4d99",
      "version": "2026-11",
      "acceptedAt": "2026-11-29T13:52:02.384Z"
     },
     {
      "key": "documents",
      "userId": "a0688273-a130-41c7-a703-6298e54f4d99",
      "version": "2026-11",
      "acceptedAt": "2026-11-29T13:52:02.384Z"
     },
     {
      "key": "fees",
      "userId": "a0688273-a130-41c7-a703-6298e54f4d99",
      "version": "2026-11",
      "acceptedAt": "2026-11-29T13:52:02.384Z"
     },
     {
      "key": "tax",
      "userId": "a0688273-a130-41c7-a703-6298e54f4d99",
      "version": "2026-11",
      "acceptedAt": "2026-11-29T13:52:02.384Z"
     },
     {
      "key": "source_of_funds",
      "userId": "a0688273-a130-41c7-a703-6298e54f4d99",
      "version": "2026-11",
      "acceptedAt": "2026-11-29T13:52:02.384Z"
     },
     {
      "key": "advice",
      "userId": "a0688273-a130-41c7-a703-6298e54f4d99",
      "version": "2026-11",
      "acceptedAt": "2026-11-29T13:52:02.384Z"
     }
    ],
    "answers": {
     "paymentMethod": "transfer"
    },
    "investorFileVersionId": null,
    "middleOfficeCheckedAt": null,
    "middleOfficeCheckedBy": null,
    "signedAt": "2026-11-29T13:52:02.384Z",
    "withdrawalEndsAt": null,
    "rejectionReasonInternal": null,
    "rejectionReasonShared": null,
    "salesforceId": null,
    "statusChangedAt": "2026-11-29T13:52:09.664Z",
    "createdAt": "2026-11-29T13:52:02.384Z",
    "updatedAt": "2026-11-29T13:52:02.384Z",
    "statusKey": "status.backoffice.info_requested",
    "actions": [],
    "payment": null,
    "paymentMethod": {
     "method": "transfer",
     "directDebitOffered": true,
     "threshold": 5000000,
     "exception": null,
     "mandate": null,
     "mandateToSign": false
    },
    "funds": null,
    "holderName": "Jeanne Laborderie",
    "fund": {
     "id": "9d675f72-3fec-49c4-a04c-f4195305cee5",
     "name": "1vest Capital Europe 3",
     "shortName": "VCE 3"
    },
    "shareClass": {
     "id": "1d0f69f3-89f9-41f6-a43f-5ed6931fb23a",
     "code": "A",
     "isin": "FR1V63091634"
    },
    "adviser": {
     "id": "24054480-2fd7-4672-a51b-437e7fe52dc3",
     "name": "Paul Verdier"
    },
    "firm": {
     "id": "b41a5d92-6622-404f-a886-3fa791071879",
     "name": "Ardéval Patrimoine"
    }
   }
  ],
  "next": null
 },
 "subscriptions/95c2a137-6332-4490-a0bd-0c249932a021": {
  "id": "95c2a137-6332-4490-a0bd-0c249932a021",
  "reference": "SOUS-590EFBDB",
  "holderId": "845c9315-e0c9-4e43-a084-9874f07ab426",
  "clientGroupId": null,
  "fundId": "9d675f72-3fec-49c4-a04c-f4195305cee5",
  "shareClassId": "1d0f69f3-89f9-41f6-a43f-5ed6931fb23a",
  "channel": "advised",
  "amount": 2000000,
  "currency": "EUR",
  "entryFeeBp": 200,
  "holdingForm": "pure_registered",
  "custodian": null,
  "kidOpenedVersion": "2026-02",
  "kidOpenedAt": "2026-11-29T13:52:02.384Z",
  "status": "under_review",
  "ownerRole": "request_addressee",
  "ownerUserId": "24054480-2fd7-4672-a51b-437e7fe52dc3",
  "initiatorUserId": "24054480-2fd7-4672-a51b-437e7fe52dc3",
  "adviserFirmId": "b41a5d92-6622-404f-a886-3fa791071879",
  "adviserUserId": "24054480-2fd7-4672-a51b-437e7fe52dc3",
  "declarationsAccepted": [
   {
    "key": "risks",
    "userId": "a0688273-a130-41c7-a703-6298e54f4d99",
    "version": "2026-11",
    "acceptedAt": "2026-11-29T13:52:02.384Z"
   },
   {
    "key": "documents",
    "userId": "a0688273-a130-41c7-a703-6298e54f4d99",
    "version": "2026-11",
    "acceptedAt": "2026-11-29T13:52:02.384Z"
   },
   {
    "key": "fees",
    "userId": "a0688273-a130-41c7-a703-6298e54f4d99",
    "version": "2026-11",
    "acceptedAt": "2026-11-29T13:52:02.384Z"
   },
   {
    "key": "tax",
    "userId": "a0688273-a130-41c7-a703-6298e54f4d99",
    "version": "2026-11",
    "acceptedAt": "2026-11-29T13:52:02.384Z"
   },
   {
    "key": "source_of_funds",
    "userId": "a0688273-a130-41c7-a703-6298e54f4d99",
    "version": "2026-11",
    "acceptedAt": "2026-11-29T13:52:02.384Z"
   },
   {
    "key": "advice",
    "userId": "a0688273-a130-41c7-a703-6298e54f4d99",
    "version": "2026-11",
    "acceptedAt": "2026-11-29T13:52:02.384Z"
   }
  ],
  "answers": {
   "paymentMethod": "transfer"
  },
  "investorFileVersionId": null,
  "middleOfficeCheckedAt": null,
  "middleOfficeCheckedBy": null,
  "signedAt": "2026-11-29T13:52:02.384Z",
  "withdrawalEndsAt": null,
  "rejectionReasonInternal": null,
  "rejectionReasonShared": null,
  "salesforceId": null,
  "statusChangedAt": "2026-11-29T13:52:09.664Z",
  "createdAt": "2026-11-29T13:52:02.384Z",
  "updatedAt": "2026-11-29T13:52:02.384Z",
  "statusKey": "status.backoffice.info_requested",
  "actions": [
   "check",
   "request_info",
   "reject",
   "cancel",
   "take_over"
  ],
  "payment": null,
  "paymentMethod": {
   "method": "transfer",
   "directDebitOffered": true,
   "threshold": 5000000,
   "exception": null,
   "mandate": null,
   "mandateToSign": false
  },
  "funds": null,
  "holderName": "Jeanne Laborderie",
  "fund": {
   "id": "9d675f72-3fec-49c4-a04c-f4195305cee5",
   "name": "1vest Capital Europe 3",
   "shortName": "VCE 3"
  },
  "shareClass": {
   "id": "1d0f69f3-89f9-41f6-a43f-5ed6931fb23a",
   "code": "A",
   "isin": "FR1V63091634"
  },
  "adviser": {
   "id": "24054480-2fd7-4672-a51b-437e7fe52dc3",
   "name": "Paul Verdier"
  },
  "firm": {
   "id": "b41a5d92-6622-404f-a886-3fa791071879",
   "name": "Ardéval Patrimoine"
  }
 },
 "subscriptions/95c2a137-6332-4490-a0bd-0c249932a021/timeline": [
  {
   "id": "5ce6f09d-1b71-4378-ac3e-5f5b81ed08f0",
   "action": "subscription.kid_opened",
   "actorUserId": "a0688273-a130-41c7-a703-6298e54f4d99",
   "actorName": "Jeanne Laborderie",
   "onBehalfOfHolderId": null,
   "source": "in_app",
   "before": null,
   "after": {
    "version": "2026-02"
   },
   "reason": null,
   "occurredAt": "2026-11-29T13:52:02.384Z"
  },
  {
   "id": "69e41bb5-c77a-408d-ac44-d0f3bd267b9e",
   "action": "subscription.send_to_client",
   "actorUserId": "24054480-2fd7-4672-a51b-437e7fe52dc3",
   "actorName": "Paul Verdier",
   "onBehalfOfHolderId": null,
   "source": "in_app",
   "before": {
    "status": "draft",
    "ownerRole": "initiator"
   },
   "after": {
    "status": "awaiting_investor",
    "ownerRole": "investor"
   },
   "reason": null,
   "occurredAt": "2026-11-29T13:52:02.384Z"
  },
  {
   "id": "61f90d34-d4c1-4c26-a522-4441f9053d2b",
   "action": "subscription.created",
   "actorUserId": "24054480-2fd7-4672-a51b-437e7fe52dc3",
   "actorName": "Paul Verdier",
   "onBehalfOfHolderId": null,
   "source": "in_app",
   "before": null,
   "after": {
    "status": "draft",
    "channel": "advised"
   },
   "reason": null,
   "occurredAt": "2026-11-29T13:52:02.384Z"
  },
  {
   "id": "0caf8643-6825-4fd0-a8d7-5beae1bc6d80",
   "action": "subscription.declarations_accepted",
   "actorUserId": "a0688273-a130-41c7-a703-6298e54f4d99",
   "actorName": "Jeanne Laborderie",
   "onBehalfOfHolderId": null,
   "source": "in_app",
   "before": null,
   "after": {
    "groups": [
     "risks",
     "documents",
     "fees",
     "tax",
     "source_of_funds",
     "advice"
    ],
    "version": "2026-11"
   },
   "reason": null,
   "occurredAt": "2026-11-29T13:52:02.384Z"
  },
  {
   "id": "b0566fbf-480f-45d2-afe0-55ab7591577a",
   "action": "subscription.complete",
   "actorUserId": "a0688273-a130-41c7-a703-6298e54f4d99",
   "actorName": "Jeanne Laborderie",
   "onBehalfOfHolderId": null,
   "source": "in_app",
   "before": {
    "status": "awaiting_investor",
    "ownerRole": "investor"
   },
   "after": {
    "status": "awaiting_adviser",
    "ownerRole": "adviser"
   },
   "reason": null,
   "occurredAt": "2026-11-29T13:52:02.384Z"
  },
  {
   "id": "defe06d7-fa8c-42ed-a2c2-bef057b98cce",
   "action": "subscription.signed",
   "actorUserId": "a0688273-a130-41c7-a703-6298e54f4d99",
   "actorName": "Jeanne Laborderie",
   "onBehalfOfHolderId": null,
   "source": "in_app",
   "before": {
    "status": "awaiting_signature",
    "ownerRole": "investor"
   },
   "after": {
    "status": "under_review",
    "ownerRole": "middle_office",
    "paymentMethod": "transfer"
   },
   "reason": null,
   "occurredAt": "2026-11-29T13:52:02.384Z"
  },
  {
   "id": "081135b6-42cd-4252-a514-449570d20026",
   "action": "subscription.attest",
   "actorUserId": "24054480-2fd7-4672-a51b-437e7fe52dc3",
   "actorName": "Paul Verdier",
   "onBehalfOfHolderId": null,
   "source": "in_app",
   "before": {
    "status": "awaiting_adviser",
    "ownerRole": "adviser"
   },
   "after": {
    "status": "awaiting_signature",
    "ownerRole": "investor"
   },
   "reason": null,
   "occurredAt": "2026-11-29T13:52:02.384Z"
  },
  {
   "id": "3e707a9d-25b8-4a34-ab76-db69a44675b7",
   "action": "subscription.filled",
   "actorUserId": "a0688273-a130-41c7-a703-6298e54f4d99",
   "actorName": "Jeanne Laborderie",
   "onBehalfOfHolderId": null,
   "source": "in_app",
   "before": {
    "answers": {}
   },
   "after": {
    "answers": {
     "paymentMethod": "transfer"
    }
   },
   "reason": null,
   "occurredAt": "2026-11-29T13:52:02.384Z"
  },
  {
   "id": "150811f8-eab5-4d1e-ab8e-a88233392332",
   "action": "subscription.info_requested",
   "actorUserId": "c68a1b25-03c6-46d4-afd9-4996097348a1",
   "actorName": "Sarah Benali",
   "onBehalfOfHolderId": null,
   "source": "in_app",
   "before": {
    "status": "under_review",
    "ownerRole": "middle_office"
   },
   "after": {
    "status": "info_requested",
    "ownerRole": "request_addressee"
   },
   "reason": null,
   "occurredAt": "2026-11-29T13:52:09.664Z"
  }
 ],
 "subscriptions/95c2a137-6332-4490-a0bd-0c249932a021/requests": [
  {
   "id": "5d1c7a0e-3b2f-4c8d-9e61-0a4f2b7c9d13",
   "subscriptionId": "95c2a137-6332-4490-a0bd-0c249932a021",
   "requirementId": null,
   "investorFileId": null,
   "templateKey": null,
   "subject": "Précision sur l'origine des fonds",
   "addresseeUserId": "user-client-1",
   "addresseeRole": "investor",
   "createdBy": "user-staff-admin",
   "dueOn": "2026-12-06",
   "status": "open",
   "answeredAt": null,
   "createdAt": "2026-11-29T14:31:00.000Z",
   "updatedAt": "2026-11-29T14:31:00.000Z"
  },
  {
   "id": "abd6bfe5-e7c0-4626-a528-cf5914e5cd8d",
   "subscriptionId": "95c2a137-6332-4490-a0bd-0c249932a021",
   "requirementId": null,
   "investorFileId": null,
   "templateKey": null,
   "subject": "1. Montant au moins égal au minimum de la part",
   "addresseeUserId": "24054480-2fd7-4672-a51b-437e7fe52dc3",
   "addresseeRole": "adviser",
   "createdBy": "c68a1b25-03c6-46d4-afd9-4996097348a1",
   "dueOn": null,
   "status": "open",
   "answeredAt": null,
   "createdAt": "2026-11-29T13:52:09.664Z",
   "updatedAt": "2026-11-29T13:52:09.666Z"
  },
  {
   "id": "8e2b4f61-7a3c-4d95-b0e8-1c6d3a9f2e47",
   "subscriptionId": "95c2a137-6332-4490-a0bd-0c249932a021",
   "requirementId": null,
   "investorFileId": null,
   "templateKey": null,
   "subject": "Données saisies pour le compte de la porteuse",
   "addresseeUserId": "user-client-1",
   "addresseeRole": "investor",
   "createdBy": "user-staff-admin",
   "dueOn": null,
   "status": "answered",
   "answeredAt": "2026-11-28T15:48:00.000Z",
   "createdAt": "2026-11-28T10:20:00.000Z",
   "updatedAt": "2026-11-28T10:20:00.000Z"
  },
  {
   "id": "c4a97d23-5e1b-4f80-a6c2-9d3e8b1f0a75",
   "subscriptionId": "95c2a137-6332-4490-a0bd-0c249932a021",
   "requirementId": null,
   "investorFileId": null,
   "templateKey": null,
   "subject": "Mandat signé sur papier : date de signature",
   "addresseeUserId": "user-adviser",
   "addresseeRole": "adviser",
   "createdBy": "user-staff-admin",
   "dueOn": "2026-11-30",
   "status": "cancelled",
   "answeredAt": null,
   "createdAt": "2026-11-27T12:40:00.000Z",
   "updatedAt": "2026-11-27T12:40:00.000Z"
  }
 ],
 "requests/5d1c7a0e-3b2f-4c8d-9e61-0a4f2b7c9d13": {
  "id": "5d1c7a0e-3b2f-4c8d-9e61-0a4f2b7c9d13",
  "subscriptionId": "95c2a137-6332-4490-a0bd-0c249932a021",
  "requirementId": null,
  "investorFileId": null,
  "templateKey": null,
  "subject": "Précision sur l'origine des fonds",
  "addresseeUserId": "user-client-1",
  "addresseeRole": "investor",
  "createdBy": "user-staff-admin",
  "dueOn": "2026-12-06",
  "status": "open",
  "answeredAt": null,
  "createdAt": "2026-11-29T14:31:00.000Z",
  "updatedAt": "2026-11-29T14:31:00.000Z",
  "closedAt": null,
  "cause": null,
  "messages": [
   {
    "id": "m1",
    "authorUserId": "user-staff-admin",
    "authorName": "Camille Rochebrune",
    "onBehalfOfHolderId": null,
    "body": "Bonjour, votre souscription est de 20 000 €. Pouvez-vous nous dire d'où viennent ces fonds : épargne, vente d'un bien, héritage, autre ? Un justificatif peut être joint à votre réponse.",
    "documentIds": [],
    "createdAt": "2026-11-29T14:31:00.000Z"
   }
  ]
 },
 "requests/abd6bfe5-e7c0-4626-a528-cf5914e5cd8d": {
  "id": "abd6bfe5-e7c0-4626-a528-cf5914e5cd8d",
  "subscriptionId": "95c2a137-6332-4490-a0bd-0c249932a021",
  "requirementId": null,
  "investorFileId": null,
  "templateKey": null,
  "subject": "1. Montant au moins égal au minimum de la part",
  "addresseeUserId": "24054480-2fd7-4672-a51b-437e7fe52dc3",
  "addresseeRole": "adviser",
  "createdBy": "c68a1b25-03c6-46d4-afd9-4996097348a1",
  "dueOn": null,
  "status": "open",
  "answeredAt": null,
  "createdAt": "2026-11-29T13:52:09.664Z",
  "updatedAt": "2026-11-29T13:52:09.666Z",
  "closedAt": null,
  "cause": null,
  "messages": [
   {
    "id": "m2",
    "authorUserId": "c68a1b25-03c6-46d4-afd9-4996097348a1",
    "authorName": "Sarah Benali",
    "onBehalfOfHolderId": null,
    "body": "Bonjour, le montant de l'ordre est sous le minimum de la part. Pouvez-vous le corriger avec votre cliente ?",
    "documentIds": [],
    "createdAt": "2026-11-29T13:52:09.664Z"
   }
  ]
 },
 "requests/8e2b4f61-7a3c-4d95-b0e8-1c6d3a9f2e47": {
  "id": "8e2b4f61-7a3c-4d95-b0e8-1c6d3a9f2e47",
  "subscriptionId": "95c2a137-6332-4490-a0bd-0c249932a021",
  "requirementId": null,
  "investorFileId": null,
  "templateKey": null,
  "subject": "Données saisies pour le compte de la porteuse",
  "addresseeUserId": "user-client-1",
  "addresseeRole": "investor",
  "createdBy": "user-staff-admin",
  "dueOn": null,
  "status": "answered",
  "answeredAt": "2026-11-28T15:48:00.000Z",
  "createdAt": "2026-11-28T10:20:00.000Z",
  "updatedAt": "2026-11-28T10:20:00.000Z",
  "closedAt": "2026-11-28T15:48:00.000Z",
  "cause": "answered",
  "messages": [
   {
    "id": "m3",
    "authorUserId": "user-staff-admin",
    "authorName": "Camille Rochebrune",
    "onBehalfOfHolderId": null,
    "body": "Bonjour, deux informations de votre dossier ont été saisies par votre conseiller : votre adresse et votre situation professionnelle. Merci de les relire et de les confirmer dans votre espace.",
    "documentIds": [],
    "createdAt": "2026-11-28T10:20:00.000Z"
   },
   {
    "id": "m4",
    "authorUserId": "user-client-1",
    "authorName": "Jeanne Laborderie",
    "onBehalfOfHolderId": null,
    "body": "Bonjour, je les ai relues : mon adresse et ma situation professionnelle sont justes. Je joins un justificatif de domicile, l'en-tête de mon relevé bancaire et l'acte de vente de mon appartement, d'où viennent les fonds.",
    "documentIds": ["3f6b1c84-2a9e-4d17-b5c0-8e4d2a7f9c31", "7c2e9a50-6d1f-4b38-a9e4-1f5b8c3d0e62", "5a8d3e17-9c42-4b6f-b1e0-7d2c4f9a6b53"],
    "createdAt": "2026-11-28T15:48:00.000Z"
   }
  ]
 },
 "requests/c4a97d23-5e1b-4f80-a6c2-9d3e8b1f0a75": {
  "id": "c4a97d23-5e1b-4f80-a6c2-9d3e8b1f0a75",
  "subscriptionId": "95c2a137-6332-4490-a0bd-0c249932a021",
  "requirementId": null,
  "investorFileId": null,
  "templateKey": null,
  "subject": "Mandat signé sur papier : date de signature",
  "addresseeUserId": "user-adviser",
  "addresseeRole": "adviser",
  "createdBy": "user-staff-admin",
  "dueOn": "2026-11-30",
  "status": "cancelled",
  "answeredAt": null,
  "createdAt": "2026-11-27T12:40:00.000Z",
  "updatedAt": "2026-11-27T12:40:00.000Z",
  "closedAt": "2026-11-29T15:20:00.000Z",
  "cause": "order_moved",
  "messages": [
   {
    "id": "m5",
    "authorUserId": "user-staff-admin",
    "authorName": "Camille Rochebrune",
    "onBehalfOfHolderId": null,
    "body": "Bonjour, sur le mandat déposé avec le bulletin, la date de signature est difficile à lire. Pouvez-vous nous la confirmer ?",
    "documentIds": [],
    "createdAt": "2026-11-27T12:40:00.000Z"
   }
  ]
 },
 "subscriptions/95c2a137-6332-4490-a0bd-0c249932a021/payments": [],
 "subscriptions/95c2a137-6332-4490-a0bd-0c249932a021/requirements": [
  {
   "id": "e2c7a9f4-3b6d-4a18-8f05-9d1b6c3e7a20",
   "investorFileId": null,
   "subscriptionId": "95c2a137-6332-4490-a0bd-0c249932a021",
   "kind": "funds_origin_evidence",
   "status": "received",
   "rejectionReason": null,
   "waivedReason": null,
   "expiresOn": null,
   "documentId": "5a8d3e17-9c42-4b6f-b1e0-7d2c4f9a6b53",
   "decidedAt": null,
   "decidedBy": null,
   "createdAt": "2026-11-28T10:20:00.000Z"
  }
 ],
 "holders": {
  "items": [
   {
    "id": "845c9315-e0c9-4e43-a084-9874f07ab426",
    "type": "person",
    "name": "Jeanne Laborderie",
    "referent": { "id": "24054480-2fd7-4672-a51b-437e7fe52dc3", "name": "Paul Verdier" },
    "file": { "id": "1e49d390-01e7-4071-aaf3-4c033aede325", "status": "in_review", "nextReviewAt": null, "dueOn": null, "due": null, "overdue": false },
    "awaiting": null,
    "value": null,
    "funds": [],
    "channel": "advised",
    "firm": { "id": "b41a5d92-6622-404f-a886-3fa791071879", "name": "Ardéval Patrimoine" },
    "clientGroup": null
   }
  ],
  "next": null,
  "scope": null,
  "inScope": 1,
  "total": 1
 },
 "holders/845c9315-e0c9-4e43-a084-9874f07ab426/timeline": {
  "items": [
   {
    "id": "b7e2c1d0-4a51-4c8e-9f3a-6d2e8a1b0c41",
    "action": "subscription.signed",
    "actorUserId": null,
    "actorName": "Jeanne Laborderie",
    "onBehalfOfHolderId": null,
    "source": "in_app",
    "before": null,
    "after": { "status": "under_review" },
    "reason": null,
    "occurredAt": "2026-11-29T13:52:02.384Z",
    "onBehalfOfName": null,
    "subject": {
     "type": "subscription",
     "id": "95c2a137-6332-4490-a0bd-0c249932a021",
     "reference": "SOUS-590EFBDB",
     "fund": { "id": "9d675f72-3fec-49c4-a04c-f4195305cee5", "name": "1vest Capital Europe 3", "shortName": "VCE 3" }
    }
   }
  ],
  "next": null
 },
 "holders/845c9315-e0c9-4e43-a084-9874f07ab426": {
  "id": "845c9315-e0c9-4e43-a084-9874f07ab426",
  "type": "person",
  "personId": "20e67319-6a48-4d77-a2ed-433d55577611",
  "organisationId": null,
  "mifidCategory": "retail",
  "channelOfOrigin": "advised",
  "clientGroupId": null,
  "adviserFirmId": "b41a5d92-6622-404f-a886-3fa791071879",
  "referentAdviserId": "24054480-2fd7-4672-a51b-437e7fe52dc3",
  "signatureRule": "one_of_n",
  "signatureLimit": null,
  "createdAt": "2026-11-29T13:52:02.384Z",
  "updatedAt": "2026-11-29T13:52:02.384Z",
  "salesforceId": null,
  "person": {
   "id": "20e67319-6a48-4d77-a2ed-433d55577611",
   "civility": "Mme",
   "firstNames": "Jeanne",
   "lastName": "Laborderie"
  },
  "organisation": null,
  "file": { "id": "1e49d390-01e7-4071-aaf3-4c033aede325", "status": "in_review", "nextReviewAt": null, "dueOn": null, "due": null, "overdue": false },
  "referent": {
   "id": "24054480-2fd7-4672-a51b-437e7fe52dc3",
   "name": "Paul Verdier",
   "email": "audit-adviser@example.test"
  },
  "adviserFirm": {
   "id": "b41a5d92-6622-404f-a886-3fa791071879",
   "name": "Ardéval Patrimoine",
   "city": "Angers"
  }
 },
 "holders/845c9315-e0c9-4e43-a084-9874f07ab426/documents": [
  {
   "id": "5a8d3e17-9c42-4b6f-b1e0-7d2c4f9a6b53",
   "class": "personal",
   "category": "funds_origin_evidence",
   "title": "acte-de-vente.pdf",
   "subscriptionId": "95c2a137-6332-4490-a0bd-0c249932a021",
   "investorFileId": null,
   "mimeType": "application/pdf",
   "sizeBytes": 1,
   "source": "upload",
   "publishedAt": null
  },
  {
   "id": "3f6b1c84-2a9e-4d17-b5c0-8e4d2a7f9c31",
   "class": "kyc",
   "category": "proof_of_address",
   "title": "justificatif-domicile.pdf",
   "subscriptionId": null,
   "investorFileId": "1e49d390-01e7-4071-aaf3-4c033aede325",
   "mimeType": "application/pdf",
   "sizeBytes": 1,
   "source": "upload",
   "publishedAt": null
  },
  {
   "id": "7c2e9a50-6d1f-4b38-a9e4-1f5b8c3d0e62",
   "class": "kyc",
   "category": "bank_statement_header",
   "title": "releve-bancaire.pdf",
   "subscriptionId": null,
   "investorFileId": "1e49d390-01e7-4071-aaf3-4c033aede325",
   "mimeType": "application/pdf",
   "sizeBytes": 1,
   "source": "upload",
   "publishedAt": null
  },
  {
   "id": "e68a2f67-c1b3-4038-a4c6-76d80722b27b",
   "class": "personal",
   "category": "suitability_report",
   "title": "Rapport d’adéquation",
   "subscriptionId": null,
   "investorFileId": null,
   "mimeType": "application/pdf",
   "sizeBytes": 1,
   "source": "demo",
   "publishedAt": null
  }
 ],
 "files/1e49d390-01e7-4071-aaf3-4c033aede325": {
  "id": "1e49d390-01e7-4071-aaf3-4c033aede325",
  "holderId": "845c9315-e0c9-4e43-a084-9874f07ab426",
  "version": 1,
  "isCurrent": "yes",
  "status": "in_review",
  "vigilanceLevel": "standard",
  "riskScore": 20,
  "riskReasons": [],
  "approvedAt": null,
  "approvedBy": null,
  "secondLookBy": null,
  "secondLookAt": null,
  "nextReviewAt": "2027-03-12",
  "reviewRuleset": "FR",
  "escalationState": "none",
  "sentToHolderAt": "2026-11-29T13:40:00.000Z",
  "metInPersonOn": "2026-11-27",
  "noteToCompliance": "Je suis la cliente depuis 2019 et je l\u2019ai reçue au cabinet le 27/11. Les fonds viennent de la vente d\u2019un appartement.",
  "rejectionReasonInternal": null,
  "rejectionReasonShared": null,
  "createdAt": "2026-11-29T13:52:02.384Z",
  "updatedAt": "2026-11-29T13:52:02.384Z",
  "blocks": [
   {
    "id": "b60ccc35-3c65-41b6-a682-20a133781f0c",
    "investorFileId": "1e49d390-01e7-4071-aaf3-4c033aede325",
    "kind": "identity",
    "version": 1,
    "data": {
     "civility": "Mme",
     "lastName": "Laborderie",
     "birthDate": "1971-09-23",
     "birthPlace": "Angers",
     "firstNames": "Jeanne",
     "idDocument": {
      "type": "identity_card",
      "number": "DEMO00000001",
      "expiresOn": "2027-02-14"
     },
     "birthCountry": "FR",
     "nationalities": [
      "FR"
     ]
    },
    "validUntil": "2027-02-14",
    "status": "up_to_date",
    "source": "adviser_on_behalf",
    "enteredBy": "24054480-2fd7-4672-a51b-437e7fe52dc3",
    "confirmedByHolderAt": null,
    "validatedBy": "20752f28-0445-402d-abda-3f64639d2af1",
    "validatedAt": "2026-03-12T09:00:00.000Z",
    "supersededAt": null,
    "createdAt": "2026-11-29T13:52:02.384Z"
   },
   {
    "id": "af09b002-6ddd-4b04-a8e0-926dbee27ce3",
    "investorFileId": "1e49d390-01e7-4071-aaf3-4c033aede325",
    "kind": "contact",
    "version": 1,
    "data": {
     "email": "audit-client@example.test",
     "phone": "+33 6 39 98 00 01",
     "address": {
      "city": "Angers",
      "line1": "12 rue de la Démonstration",
      "country": "FR",
      "postalCode": "69002"
     }
    },
    "validUntil": null,
    "status": "up_to_date",
    "source": "adviser_on_behalf",
    "enteredBy": "24054480-2fd7-4672-a51b-437e7fe52dc3",
    "confirmedByHolderAt": null,
    "validatedBy": "20752f28-0445-402d-abda-3f64639d2af1",
    "validatedAt": "2026-03-12T09:00:00.000Z",
    "supersededAt": null,
    "createdAt": "2026-11-29T13:52:02.384Z"
   },
   {
    "id": "2be4bfb3-591b-4469-a140-c1f49d2d3c27",
    "investorFileId": "1e49d390-01e7-4071-aaf3-4c033aede325",
    "kind": "wealth_and_source_of_funds",
    "version": 1,
    "data": {
     "incomeBand": "100k_to_200k",
     "netWealthBand": "1m_to_3m",
     "sourceOfFunds": [
      "savings"
     ],
     "financialAssetsBand": "300k_to_1m"
    },
    "validUntil": null,
    "status": "up_to_date",
    "source": "adviser_on_behalf",
    "enteredBy": "24054480-2fd7-4672-a51b-437e7fe52dc3",
    "confirmedByHolderAt": null,
    "validatedBy": "20752f28-0445-402d-abda-3f64639d2af1",
    "validatedAt": "2026-03-12T09:00:00.000Z",
    "supersededAt": null,
    "createdAt": "2026-11-29T13:52:02.384Z"
   },
   {
    "id": "93b4b322-a405-41dc-ab60-01a45e2c11b8",
    "investorFileId": "1e49d390-01e7-4071-aaf3-4c033aede325",
    "kind": "tax_residence",
    "version": 1,
    "data": {
     "usPerson": false,
     "residences": [
      {
       "tin": "DEMO-TIN-0001",
       "country": "FR"
      }
     ]
    },
    "validUntil": null,
    "status": "up_to_date",
    "source": "adviser_on_behalf",
    "enteredBy": "24054480-2fd7-4672-a51b-437e7fe52dc3",
    "confirmedByHolderAt": null,
    "validatedBy": "20752f28-0445-402d-abda-3f64639d2af1",
    "validatedAt": "2026-03-12T09:00:00.000Z",
    "supersededAt": null,
    "createdAt": "2026-11-29T13:52:02.384Z"
   },
   {
    "id": "fb62b284-f261-4efb-a031-070fb7ce7a15",
    "investorFileId": "1e49d390-01e7-4071-aaf3-4c033aede325",
    "kind": "bank_details",
    "version": 1,
    "data": {
     "iban": "FR00 0000 0000 0000 0000 0000 000",
     "accountHolder": "Jeanne Laborderie"
    },
    "validUntil": null,
    "status": "up_to_date",
    "source": "adviser_on_behalf",
    "enteredBy": "24054480-2fd7-4672-a51b-437e7fe52dc3",
    "confirmedByHolderAt": null,
    "validatedBy": "20752f28-0445-402d-abda-3f64639d2af1",
    "validatedAt": "2026-03-12T09:00:00.000Z",
    "supersededAt": null,
    "createdAt": "2026-11-29T13:52:02.384Z"
   },
   {
    "id": "dd6add89-48d6-4797-aaef-b245b0443837",
    "investorFileId": "1e49d390-01e7-4071-aaf3-4c033aede325",
    "kind": "pep_status",
    "version": 1,
    "data": {
     "isPep": false,
     "closeToPep": false
    },
    "validUntil": null,
    "status": "up_to_date",
    "source": "adviser_on_behalf",
    "enteredBy": "24054480-2fd7-4672-a51b-437e7fe52dc3",
    "confirmedByHolderAt": null,
    "validatedBy": "20752f28-0445-402d-abda-3f64639d2af1",
    "validatedAt": "2026-03-12T09:00:00.000Z",
    "supersededAt": null,
    "createdAt": "2026-11-29T13:52:02.384Z"
   }
  ],
  "requirements": [
   {
    "id": "b5e1d7a2-4c93-4f06-8a2d-6e0f3b9c1d48",
    "investorFileId": "1e49d390-01e7-4071-aaf3-4c033aede325",
    "subscriptionId": null,
    "kind": "proof_of_address",
    "status": "accepted",
    "rejectionReason": null,
    "waivedReason": null,
    "expiresOn": null,
    "documentId": "3f6b1c84-2a9e-4d17-b5c0-8e4d2a7f9c31",
    "decidedAt": "2026-11-28T16:05:00.000Z",
    "decidedBy": "user-staff-compliance",
    "createdAt": "2026-11-28T10:20:00.000Z"
   },
   {
    "id": "d9a3f2c6-1b7e-4d85-9c40-2a6e8f1b5d37",
    "investorFileId": "1e49d390-01e7-4071-aaf3-4c033aede325",
    "subscriptionId": null,
    "kind": "bank_statement_header",
    "status": "in_review",
    "rejectionReason": null,
    "waivedReason": null,
    "expiresOn": null,
    "documentId": "7c2e9a50-6d1f-4b38-a9e4-1f5b8c3d0e62",
    "decidedAt": null,
    "decidedBy": null,
    "createdAt": "2026-11-28T10:20:00.000Z"
   }
  ],
  "requests": [],
  "screening": [
   {
    "runId": "466de18f-66ef-45bc-a535-ae0d725dd80e",
    "provider": "opensanctions",
    "trigger": "file_submitted",
    "ranAt": "2026-03-12T09:00:00.000Z",
    "personId": "20e67319-6a48-4d77-a2ed-433d55577611",
    "organisationId": null,
    "hitId": null,
    "name": null,
    "scoreBp": null,
    "topics": null,
    "decision": null,
    "reason": null
   },
   {
    "runId": "2f9cf5b2-09f9-4728-a78f-815ec58649af",
    "provider": "opensanctions",
    "trigger": "subscription",
    "ranAt": "2026-11-29T13:52:02.384Z",
    "personId": "20e67319-6a48-4d77-a2ed-433d55577611",
    "organisationId": null,
    "hitId": "e55a8ac6-c545-4780-a25e-50469d552925",
    "name": "Jeanne Laborderie",
    "scoreBp": 7800,
    "topics": [
     "role.pep"
    ],
    "decision": "pending",
    "reason": null
   }
  ]
 },
 "files/1e49d390-01e7-4071-aaf3-4c033aede325/timeline": [
  {
   "id": "0b7c1d2e-3f40-4a5b-8c6d-7e8f9a0b1c2d",
   "action": "file.sent_to_holder",
   "actorUserId": "d1d1d1d1-0000-4000-8000-000000000001",
   "actorName": "Paul Verdier",
   "actorSide": "partner",
   "onBehalfOfHolderId": null,
   "source": "in_app",
   "before": null,
   "after": { "metInPersonOn": "2026-11-27" },
   "reason": null,
   "occurredAt": "2026-11-29T13:40:00.000Z"
  },
  {
   "id": "5d6e7f80-91a2-4b3c-8d4e-5f60718293a4",
   "action": "file.submitted",
   "actorUserId": null,
   "actorName": "Jeanne Laborderie",
   "actorSide": "investor",
   "onBehalfOfHolderId": null,
   "source": "in_app",
   "before": { "status": "draft" },
   "after": { "status": "submitted" },
   "reason": null,
   "occurredAt": "2026-11-29T14:10:00.000Z"
  },
  {
   "id": "ea0cf1a7-afad-4968-a938-9a7aca877a79",
   "action": "file.screened",
   "actorUserId": "a0688273-a130-41c7-a703-6298e54f4d99",
   "actorName": "Jeanne Laborderie",
   "onBehalfOfHolderId": null,
   "source": "in_app",
   "before": null,
   "after": {
    "hits": 1,
    "trigger": "subscription",
    "provider": "opensanctions",
    "subjects": 1
   },
   "reason": null,
   "occurredAt": "2026-11-29T13:52:02.384Z"
  },
  {
   "id": "9a53cda4-256f-438a-a90d-53b655aa3cb9",
   "action": "staff.read",
   "actorUserId": "c68a1b25-03c6-46d4-afd9-4996097348a1",
   "actorName": "Sarah Benali",
   "onBehalfOfHolderId": null,
   "source": "in_app",
   "before": null,
   "after": null,
   "reason": null,
   "occurredAt": "2026-11-29T13:52:08.407Z"
  },
  {
   "id": "fc34b85c-ba9e-454a-a7fb-18f83f6b5cec",
   "action": "staff.read",
   "actorUserId": "c68a1b25-03c6-46d4-afd9-4996097348a1",
   "actorName": "Sarah Benali",
   "onBehalfOfHolderId": null,
   "source": "in_app",
   "before": null,
   "after": null,
   "reason": null,
   "occurredAt": "2026-11-29T13:52:10.465Z"
  },
  {
   "id": "9a36cebc-eeb4-4599-a649-82318c895dfb",
   "action": "staff.read",
   "actorUserId": "c68a1b25-03c6-46d4-afd9-4996097348a1",
   "actorName": "Sarah Benali",
   "onBehalfOfHolderId": null,
   "source": "in_app",
   "before": null,
   "after": null,
   "reason": null,
   "occurredAt": "2026-11-29T13:52:10.548Z"
  },
  {
   "id": "ca11765f-5c32-484c-ae6f-840b959a3121",
   "action": "staff.read",
   "actorUserId": "c68a1b25-03c6-46d4-afd9-4996097348a1",
   "actorName": "Sarah Benali",
   "onBehalfOfHolderId": null,
   "source": "in_app",
   "before": null,
   "after": null,
   "reason": null,
   "occurredAt": "2026-11-29T13:52:11.759Z"
  },
  {
   "id": "6329aca6-61eb-401d-a3ac-e5cf2d27ae14",
   "action": "staff.read",
   "actorUserId": "c68a1b25-03c6-46d4-afd9-4996097348a1",
   "actorName": "Sarah Benali",
   "onBehalfOfHolderId": null,
   "source": "in_app",
   "before": null,
   "after": null,
   "reason": null,
   "occurredAt": "2026-11-29T13:52:11.829Z"
  },
  {
   "id": "cc1adf03-ca6b-4477-a273-db418e8de52d",
   "action": "staff.read",
   "actorUserId": "20752f28-0445-402d-abda-3f64639d2af1",
   "actorName": "Isabelle Kerjean",
   "onBehalfOfHolderId": null,
   "source": "in_app",
   "before": null,
   "after": null,
   "reason": null,
   "occurredAt": "2026-11-29T13:53:19.121Z"
  },
  {
   "id": "dd0d8ec9-25fa-4652-a6f3-868bba8ccd18",
   "action": "staff.read",
   "actorUserId": "20752f28-0445-402d-abda-3f64639d2af1",
   "actorName": "Isabelle Kerjean",
   "onBehalfOfHolderId": null,
   "source": "in_app",
   "before": null,
   "after": null,
   "reason": null,
   "occurredAt": "2026-11-29T13:53:19.187Z"
  }
 ],
 "funds": {
  "items": [
   {
    "id": "9d675f72-3fec-49c4-a04c-f4195305cee5",
    "code": "onevest-capital-europe-3",
    "name": "1vest Capital Europe 3",
    "shortName": "VCE 3",
    "legalForm": "FCPR fiscal",
    "status": "open",
    "fundType": "evergreen",
    "strategy": null,
    "isEltif": false,
    "sfdrArticle": null,
    "riskIndicator": null,
    "lockUp": null,
    "horizonYears": null,
    "depositary": "Lutèce Securities Services",
    "domicile": "FR",
    "withdrawalPeriodDays": null,
    "dealingCalendar": {
     "subscriptionEnd": null,
     "subscriptionStart": "2018-07-31",
     "valuationFrequency": "Hebdomadaire"
    },
    "declarations": null,
    "openForSubscription": true,
    "simulated": false,
    "shareClasses": [
     {
      "id": "1d0f69f3-89f9-41f6-a43f-5ed6931fb23a",
      "code": "A",
      "isin": "FR1V63091634",
      "currency": "EUR",
      "minimumAmount": 2000000,
      "entryFeeCapBp": null,
      "entryFeeDirectBp": null,
      "ongoingCostsBp": null,
      "subscriberKinds": ["natural_person", "legal_person"],
      "professionalOnly": false,
      "nominal": 10000,
      "unitDecimals": 3,
      "nav": {
       "value": "158.510000",
       "date": "2026-11-13"
      }
     },
     {
      "id": "b1ad4a7d-0f46-4a40-a65c-aff2e9894e2c",
      "code": "C",
      "isin": "FR1V59983281",
      "currency": "EUR",
      "minimumAmount": null,
      "entryFeeCapBp": null,
      "entryFeeDirectBp": null,
      "ongoingCostsBp": null,
      "subscriberKinds": ["insurer"],
      "professionalOnly": true,
      "nominal": 10000,
      "unitDecimals": 3,
      "nav": {
       "value": "158.360000",
       "date": "2026-11-24"
      }
     },
     {
      "id": "62256f64-5cdb-42f1-ad11-84e92afafd2c",
      "code": "D",
      "isin": "FR1V42159833",
      "currency": "EUR",
      "minimumAmount": null,
      "entryFeeCapBp": null,
      "entryFeeDirectBp": null,
      "ongoingCostsBp": null,
      "subscriberKinds": ["financial_institution", "natural_person", "legal_person"],
      "professionalOnly": false,
      "nominal": 10000,
      "unitDecimals": 3,
      "nav": {
       "value": "162.910000",
       "date": "2026-11-24"
      }
     },
     {
      "id": "2e036b76-0f36-41a5-af93-96ab67c59fce",
      "code": "E",
      "isin": "FR1V48014735",
      "currency": "EUR",
      "minimumAmount": 2000000,
      "entryFeeCapBp": null,
      "entryFeeDirectBp": null,
      "ongoingCostsBp": null,
      "subscriberKinds": ["insurer"],
      "professionalOnly": false,
      "nominal": 10000,
      "unitDecimals": 3,
      "nav": {
       "value": "100.000000",
       "date": "2026-11-24"
      }
     },
     {
      "id": "659843d8-9381-4dd0-a93d-d994a68514e3",
      "code": "L",
      "isin": "FR1V08941331",
      "currency": "EUR",
      "minimumAmount": null,
      "entryFeeCapBp": null,
      "entryFeeDirectBp": null,
      "ongoingCostsBp": null,
      "subscriberKinds": ["insurer", "natural_person", "legal_person"],
      "professionalOnly": false,
      "nominal": 10000,
      "unitDecimals": 3,
      "nav": {
       "value": "156.680000",
       "date": "2026-06-30"
      }
     }
    ],
    "reservedClasses": 0
   }
  ],
  "next": null
 },
 "funds/9d675f72-3fec-49c4-a04c-f4195305cee5": {
  "id": "9d675f72-3fec-49c4-a04c-f4195305cee5",
  "code": "onevest-capital-europe-3",
  "name": "1vest Capital Europe 3",
  "shortName": "VCE 3",
  "legalForm": "FCPR fiscal",
  "status": "open",
  "fundType": "evergreen",
  "strategy": null,
  "isEltif": false,
  "sfdrArticle": null,
  "riskIndicator": null,
  "lockUp": null,
  "horizonYears": null,
  "depositary": "Lutèce Securities Services",
  "domicile": "FR",
  "withdrawalPeriodDays": null,
  "dealingCalendar": {
   "subscriptionEnd": null,
   "subscriptionStart": "2018-07-31",
   "valuationFrequency": "Hebdomadaire"
  },
  "declarations": null,
  "openForSubscription": true,
  "simulated": false,
  "shareClasses": [
   {
    "id": "1d0f69f3-89f9-41f6-a43f-5ed6931fb23a",
    "code": "A",
    "isin": "FR1V63091634",
    "currency": "EUR",
    "minimumAmount": 2000000,
    "entryFeeCapBp": null,
    "entryFeeDirectBp": null,
    "ongoingCostsBp": null,
    "subscriberKinds": ["natural_person", "legal_person"],
    "professionalOnly": false,
    "nominal": 10000,
    "unitDecimals": 3,
    "nav": {
     "value": "158.510000",
     "date": "2026-11-13"
    }
   },
   {
    "id": "b1ad4a7d-0f46-4a40-a65c-aff2e9894e2c",
    "code": "C",
    "isin": "FR1V59983281",
    "currency": "EUR",
    "minimumAmount": null,
    "entryFeeCapBp": null,
    "entryFeeDirectBp": null,
    "ongoingCostsBp": null,
    "subscriberKinds": ["insurer"],
    "professionalOnly": true,
    "nominal": 10000,
    "unitDecimals": 3,
    "nav": {
     "value": "158.360000",
     "date": "2026-11-24"
    }
   },
   {
    "id": "62256f64-5cdb-42f1-ad11-84e92afafd2c",
    "code": "D",
    "isin": "FR1V42159833",
    "currency": "EUR",
    "minimumAmount": null,
    "entryFeeCapBp": null,
    "entryFeeDirectBp": null,
    "ongoingCostsBp": null,
    "subscriberKinds": ["financial_institution", "natural_person", "legal_person"],
    "professionalOnly": false,
    "nominal": 10000,
    "unitDecimals": 3,
    "nav": {
     "value": "162.910000",
     "date": "2026-11-24"
    }
   },
   {
    "id": "2e036b76-0f36-41a5-af93-96ab67c59fce",
    "code": "E",
    "isin": "FR1V48014735",
    "currency": "EUR",
    "minimumAmount": 2000000,
    "entryFeeCapBp": null,
    "entryFeeDirectBp": null,
    "ongoingCostsBp": null,
    "subscriberKinds": ["insurer"],
    "professionalOnly": false,
    "nominal": 10000,
    "unitDecimals": 3,
    "nav": {
     "value": "100.000000",
     "date": "2026-11-24"
    }
   },
   {
    "id": "659843d8-9381-4dd0-a93d-d994a68514e3",
    "code": "L",
    "isin": "FR1V08941331",
    "currency": "EUR",
    "minimumAmount": null,
    "entryFeeCapBp": null,
    "entryFeeDirectBp": null,
    "ongoingCostsBp": null,
    "subscriberKinds": ["insurer", "natural_person", "legal_person"],
    "professionalOnly": false,
    "nominal": 10000,
    "unitDecimals": 3,
    "nav": {
     "value": "156.680000",
     "date": "2026-06-30"
    }
   }
  ],
  "reservedClasses": 0
 },
 "centralisations/preview": {
  "shareClass": {
   "id": "1d0f69f3-89f9-41f6-a43f-5ed6931fb23a",
   "code": "A",
   "isin": "FR1V63091634",
   "unitDecimals": 3,
   "currency": "EUR"
  },
  "fund": {
   "id": "9d675f72-3fec-49c4-a04c-f4195305cee5",
   "name": "1vest Capital Europe 3",
   "shortName": "VCE 3"
  },
  "cutOffDate": "2026-11-13",
  "nav": {
   "id": "nav-audit",
   "date": "2026-11-13",
   "value": "158.510000"
  },
  "blocking": [],
  "lines": [
   {
    "subscriptionId": "95c2a137-6332-4490-a0bd-0c249932a021",
    "reference": "SOUS-590EFBDB",
    "holderId": "845c9315-e0c9-4e43-a084-9874f07ab426",
    "holderName": "Jeanne Laborderie",
    "amount": 2000000,
    "currency": "EUR",
    "state": "ready",
    "gate": null,
    "withdrawalEndsAt": null,
    "unitsScaled": 126175,
    "remainder": 0
   }
  ],
  "totals": {
   "count": 1,
   "amount": 2000000,
   "unitsScaled": 126175,
   "remainder": 0
  }
 },
 "centralisations": {
  "items": [
   {
    "id": "run-audit",
    "runAt": "2026-11-06T14:10:00.000Z",
    "runBy": {
     "id": "user-staff-middle-office",
     "name": "Sarah Benali"
    },
    "fund": {
     "id": "9d675f72-3fec-49c4-a04c-f4195305cee5",
     "name": "1vest Capital Europe 3",
     "shortName": "VCE 3"
    },
    "shareClass": {
     "id": "1d0f69f3-89f9-41f6-a43f-5ed6931fb23a",
     "code": "A",
     "unitDecimals": 3,
     "currency": "EUR"
    },
    "cutOffDate": "2026-10-30",
    "nav": {
     "id": "nav-audit-0",
     "value": "157.900000"
    },
    "totals": {
     "count": 1,
     "amount": 2500000,
     "currency": "EUR",
     "unitsScaled": 158328
    }
   }
  ],
  "next": null
 },
 "outbox": {
  "items": [
   { "id": "0b9e2f4a-1c3d-4e5f-8a6b-7c8d9e0f1a21", "template": "sign-in.investor", "subjectKey": "email.sign_in.investor.subject", "recipientAddress": "demo.mailbox+audit1@example.test", "recipient": { "name": "Jeanne Laborderie", "audience": "investor", "civility": "Mme", "firm": null, "roles": [] }, "status": "pending", "lastError": "smtp_connection", "retry": { "failedAt": "2026-11-12T08:40:00.000Z", "nextAt": "2026-11-12T08:42:00.000Z", "attempt": 2, "of": 3 }, "sentAt": null, "createdAt": "2026-11-12T08:40:00.000Z" },
   { "id": "0b9e2f4a-1c3d-4e5f-8a6b-7c8d9e0f1a22", "template": "notice.E7", "subjectKey": "email.notice.E7.subject", "recipientAddress": "demo.mailbox+audit1@example.test", "recipient": { "name": "Jeanne Laborderie", "audience": "investor", "civility": "Mme", "firm": null, "roles": [] }, "status": "sent", "lastError": null, "retry": null, "sentAt": "2026-11-12T08:12:00.000Z", "createdAt": "2026-11-12T08:12:00.000Z" },
   { "id": "0b9e2f4a-1c3d-4e5f-8a6b-7c8d9e0f1a23", "template": "sign-in.partner", "subjectKey": "email.sign_in.partner.subject", "recipientAddress": "demo.mailbox+audit2@example.test", "recipient": { "name": "Paul Verdier", "audience": "partner", "civility": null, "firm": "Ardéval Patrimoine", "roles": [] }, "status": "sent", "lastError": null, "retry": null, "sentAt": "2026-11-12T07:47:00.000Z", "createdAt": "2026-11-12T07:47:00.000Z" },
   { "id": "0b9e2f4a-1c3d-4e5f-8a6b-7c8d9e0f1a24", "template": "notice.E8", "subjectKey": "email.notice.E8.subject", "recipientAddress": "demo.mailbox+audit3@example.test", "recipient": { "name": "Henri Valcourt", "audience": "investor", "civility": "M.", "firm": null, "roles": [] }, "status": "failed", "lastError": "smtp_rejected", "retry": null, "sentAt": null, "createdAt": "2026-11-12T07:30:00.000Z" },
   { "id": "0b9e2f4a-1c3d-4e5f-8a6b-7c8d9e0f1a25", "template": "invitation.E2", "subjectKey": "email.invitation.E2.subject", "recipientAddress": "•••@example.org", "recipient": null, "status": "held", "lastError": "no_transport", "retry": null, "sentAt": null, "createdAt": "2026-11-11T15:05:00.000Z" }
  ],
  "next": null
 },
 /* BO-90 « Utilisateurs et rôles »: the six accounts of D3 `BO-90-utilisateurs`. */
 "staff-accounts": {
  "items": [
   { "id": "user-staff-admin", "name": "Camille Rochebrune", "roles": ["admin"], "secondApproval": false, "since": "2026-11-02T08:00:00.000Z", "lastSignInAt": "2026-11-12T06:58:00.000Z", "you": true },
   { "id": "user-staff-middle-office", "name": "Sarah Benali", "roles": ["middle_office"], "secondApproval": false, "since": "2026-11-02T08:00:00.000Z", "lastSignInAt": "2026-11-12T07:41:00.000Z", "you": false },
   { "id": "user-staff-middle-office-second", "name": "Théo Morvan", "roles": ["middle_office"], "secondApproval": true, "since": "2026-11-02T08:00:00.000Z", "lastSignInAt": "2026-11-11T16:20:00.000Z", "you": false },
   { "id": "user-staff-compliance", "name": "Isabelle Kerjean", "roles": ["compliance"], "secondApproval": false, "since": "2026-11-02T08:00:00.000Z", "lastSignInAt": "2026-11-12T07:15:00.000Z", "you": false },
   { "id": "user-staff-compliance-second", "name": "Thomas Lemaire-Dutour", "roles": ["compliance"], "secondApproval": false, "since": "2026-11-02T08:00:00.000Z", "lastSignInAt": "2026-11-11T17:02:00.000Z", "you": false },
   { "id": "user-staff-sales", "name": "Grégoire Aubertin-Lesueur", "roles": ["sales"], "secondApproval": false, "since": "2026-11-02T08:00:00.000Z", "lastSignInAt": "2026-11-12T08:05:00.000Z", "you": false }
  ]
 },
 "demo": {
  "lastRestore": {
   "kind": "reset",
   "checkpoint": null,
   "at": "2026-11-12T07:00:00.000Z",
   "by": {
    "id": "user-staff-admin",
    "name": "Camille Rochebrune"
   }
  }
 },
 /* BO-84 « Lancer un trimestre », step 1: one quarter open, the next not ended, the last issued. */
 "retro-runs/choices": {
  "quarters": [
   { "start": "2026-10-01", "end": "2026-12-31", "year": 2026, "q": 4, "days": 92, "state": "not_ended" },
   { "start": "2026-07-01", "end": "2026-09-30", "year": 2026, "q": 3, "days": 92, "state": "open" },
   { "start": "2026-04-01", "end": "2026-06-30", "year": 2026, "q": 2, "days": 91, "state": "issued" }
  ],
  "funds": [
   { "id": "fund-audit-1", "name": "Fonds d’audit Croissance", "shortName": "FAC" },
   { "id": "fund-audit-2", "name": "Fonds d’audit Entreprises", "shortName": "FAE" }
  ]
 },
 /* BO-84 « Lancer un trimestre », step 2: three firms each held for one reason and one ready, two holdings with no firm, a holding shared. */
 "retro-runs/preview": {
  "period": { "start": "2026-07-01", "end": "2026-09-30", "year": 2026, "q": 3, "days": 92 },
  "funds": [
   { "id": "fund-audit-1", "name": "Fonds d’audit Croissance", "shortName": "FAC" },
   { "id": "fund-audit-2", "name": "Fonds d’audit Entreprises", "shortName": "FAE" }
  ],
  "totals": { "firms": 4, "lines": 28, "amount": 321523, "held": { "amount": 316403, "count": 3 } },
  "firms": [
   { "id": "firm-audit-1", "name": "Ardéval Patrimoine", "lines": 19, "amount": 271928, "holdReasons": ["attestation_missing"], "billing": null, "agreement": null },
   { "id": "firm-audit-2", "name": "Cabinet Sorlin Finance", "lines": 3, "amount": 31845, "holdReasons": ["bank_details_unverified"], "billing": { "changedOn": "2026-10-02", "missing": false }, "agreement": null },
   { "id": "firm-audit-3", "name": "Cabinet Moirans Conseil", "lines": 2, "amount": 12630, "holdReasons": ["agreement_not_in_force"], "billing": null, "agreement": { "status": "ended", "endsOn": "2026-06-30" } },
   { "id": "firm-audit-4", "name": "Cabinet Ostral", "lines": 4, "amount": 5120, "holdReasons": [], "billing": null, "agreement": null }
  ],
  "withoutFirm": [
   { "holderId": "holder-audit-1", "name": "Aglaé Vernoux", "shareClassId": "class-audit-1", "fundShortName": "FAC", "classCode": "A", "unitsScaled": 10000, "amount": 2060 },
   { "holderId": "holder-audit-2", "name": "Eudes Chambaret", "shareClassId": "class-audit-1", "fundShortName": "FAC", "classCode": "A", "unitsScaled": 10000, "amount": 2060 }
  ],
  "ratesAboveMax": [],
  "shared": [
   { "holderId": "holder-audit-3", "name": "Romane Liautard", "shareClassId": "class-audit-1", "fundShortName": "FAC", "classCode": "A", "firms": [ { "id": "firm-audit-4", "name": "Cabinet Ostral", "days": 46 }, { "id": "firm-audit-1", "name": "Ardéval Patrimoine", "days": 46 } ], "changedOn": "2026-08-16" }
  ],
  "bases": [
   { "shareClassId": "class-audit-1", "fundName": "Fonds d’audit Croissance", "fundShortName": "FAC", "classCode": "A", "base": "nav_share", "navDate": "2026-09-25" },
   { "shareClassId": "class-audit-2", "fundName": "Fonds d’audit Entreprises", "fundShortName": "FAE", "classCode": "A", "base": "subscriptions_net", "navDate": null }
  ]
 },
 /* BO-84: the quarter's statements and one statement, its firm's invoice deposited (a control to look at) and its new account to check. */
 "retro-statements": {
  "runs": [
   {
    "id": "4c1d2e3f-5a6b-4c7d-8e9f-0a1b2c3d4e50",
    "period": {
     "start": "2026-07-01",
     "end": "2026-09-30"
    },
    "issuedAt": "2026-10-15T08:00:00.000Z",
    "author": null,
    "funds": 3,
    "firms": 2,
    "lines": 6,
    "amount": 271928,
    "paid": 0
   },
   {
    "id": "4c1d2e3f-5a6b-4c7d-8e9f-0a1b2c3d4e51",
    "period": {
     "start": "2026-04-01",
     "end": "2026-06-30"
    },
    "issuedAt": "2026-07-15T08:00:00.000Z",
    "author": null,
    "funds": 3,
    "firms": 2,
    "lines": 7,
    "amount": 262302,
    "paid": 262302
   },
   {
    "id": "4c1d2e3f-5a6b-4c7d-8e9f-0a1b2c3d4e52",
    "period": {
     "start": "2026-01-01",
     "end": "2026-03-31"
    },
    "issuedAt": "2026-04-15T08:00:00.000Z",
    "author": null,
    "funds": 3,
    "firms": 2,
    "lines": 8,
    "amount": 217410,
    "paid": 217410
   }
  ],
  "statements": [
   {
    "id": "e3b7c1d4-5a6f-4b8e-9c0d-1f2a3b4c5d61",
    "number": "ARD-2026-T3",
    "period": {
     "start": "2026-07-01",
     "end": "2026-09-30",
     "year": 2026,
     "q": 3
    },
    "startsOn": null,
    "issuedOn": "2026-10-15",
    "amountBeforeTax": 56090,
    "status": "invoice_received",
    "holdReasons": [],
    "paidOn": null,
    "firm": {
     "id": "b41a5d92-6622-404f-a886-3fa791071879",
     "name": "Ardéval Patrimoine"
    },
    "periodDays": 92,
    "lineCount": 6,
    "vatBp": 2000,
    "vat": 11218,
    "amountWithTax": 67308,
    "invoice": {
     "number": "AP-2026-031",
     "issuer": "firm",
     "mode": "firm_invoice",
     "documentId": "9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c61",
     "receivedAt": "2026-11-28T09:00:00.000Z",
     "receivedBy": "Paul Verdier"
    },
    "approvedAt": null,
    "payment": {
     "ibanEnd": "0042",
     "country": "FR76",
     "verifiedOn": null,
     "vatRegime": "standard"
    },
    "firmName": "Ardéval Patrimoine",
    "threshold": 500000,
    "secondNeeded": false,
    "approvals": {
     "first": null,
     "second": null
    },
    "paid": null,
    "deposit": {
     "read": {
      "number": "AP-2026-031",
      "amount": 67308,
      "vat": 11218,
      "issuer": "Ardéval Patrimoine",
      "addressee": null
     },
     "asRead": {
      "number": true,
      "amount": true
     },
     "numberSeen": null,
     "blocks": [],
     "ours": "AF-2026-T3-0042"
    },
    "agreement": {
     "status": "in_force",
     "startsOn": "2025-02-03",
     "endsOn": null
    },
    "attestation": {
     "year": 2026,
     "status": "sent",
     "signedAt": "2026-01-14T09:00:00.000Z"
    },
    "billing": {
     "state": "to_check",
     "country": "FR",
     "ibanEnd": "0042",
     "iban": "FR7600000000000000000000042",
     "ibanValid": true,
     "sepa": true,
     "elsewhere": false,
     "changedOn": "2026-11-27",
     "verified": null,
     "change": {
      "at": "2026-11-27T10:00:00.000Z",
      "userId": "24054480-2fd7-4672-a51b-437e7fe52dc3",
      "name": "Paul Verdier",
      "civility": "M.",
      "documentId": "9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c62",
      "method": "email_code",
      "asRead": true,
      "read": {
       "accountHolder": "Ardéval Patrimoine",
       "ibanEnd": "0042"
      },
      "previous": {
       "ibanEnd": "0031",
       "country": "FR",
       "verifiedOn": "2025-02-10"
      }
     },
     "refused": null
    }
   },
   {
    "id": "e3b7c1d4-5a6f-4b8e-9c0d-1f2a3b4c5d62",
    "number": "COR-2026-T3",
    "period": {
     "start": "2026-07-01",
     "end": "2026-09-30",
     "year": 2026,
     "q": 3
    },
    "startsOn": null,
    "issuedOn": "2026-10-15",
    "amountBeforeTax": 56090,
    "status": "approved",
    "holdReasons": [],
    "paidOn": null,
    "firm": {
     "id": "1562f04b-1101-4949-8d2b-475192d35326",
     "name": "Corvelle Gestion Privée"
    },
    "periodDays": 92,
    "lineCount": 6,
    "vatBp": 2000,
    "vat": 11218,
    "amountWithTax": 67308,
    "invoice": {
     "number": "AF-2026-T3-0043",
     "issuer": "onevest",
     "mode": "self_billing",
     "documentId": null,
     "receivedAt": "2026-11-28T09:00:00.000Z",
     "receivedBy": "Hugo Tavernier"
    },
    "approvedAt": "2026-11-25T10:00:00.000Z",
    "payment": {
     "ibanEnd": "0042",
     "country": "FR76",
     "verifiedOn": null,
     "vatRegime": "standard"
    },
    "firmName": "Corvelle Gestion Privée",
    "threshold": 500000,
    "secondNeeded": false,
    "approvals": {
     "first": {
      "userId": "a7c0a1e2-0000-4000-8000-000000000002",
      "name": "Mathilde Sorel",
      "at": "2026-11-25T10:00:00.000Z"
     },
     "second": null
    },
    "paid": null,
    "deposit": null,
    "agreement": {
     "status": "in_force",
     "startsOn": "2025-02-03",
     "endsOn": null
    },
    "attestation": {
     "year": 2026,
     "status": "sent",
     "signedAt": "2026-01-14T09:00:00.000Z"
    },
    "billing": {
     "state": "verified",
     "country": "FR",
     "ibanEnd": "0042",
     "iban": "FR7600000000000000000000042",
     "ibanValid": true,
     "sepa": true,
     "elsewhere": false,
     "changedOn": null,
     "verified": {
      "on": "2025-06-20",
      "userId": "a7c0a1e2-0000-4000-8000-000000000002",
      "name": "Mathilde Sorel"
     },
     "change": null,
     "refused": null
    }
   }
  ],
  "threshold": 500000
 },
 "retro-statements/e3b7c1d4-5a6f-4b8e-9c0d-1f2a3b4c5d61": {
  "id": "e3b7c1d4-5a6f-4b8e-9c0d-1f2a3b4c5d61",
  "number": "ARD-2026-T3",
  "period": {
   "start": "2026-07-01",
   "end": "2026-09-30",
   "year": 2026,
   "q": 3
  },
  "startsOn": null,
  "issuedOn": "2026-10-15",
  "amountBeforeTax": 56090,
  "status": "invoice_received",
  "holdReasons": [],
  "paidOn": null,
  "firm": {
   "id": "b41a5d92-6622-404f-a886-3fa791071879",
   "name": "Ardéval Patrimoine"
  },
  "periodDays": 92,
  "groups": [
   {
    "shareClassId": "7c2e4f60-1a2b-4c3d-9e4f-5a6b7c8d9e01",
    "fundName": "1vest Capital Europe 3",
    "fundShortName": "VCE 3",
    "classCode": "A",
    "base": "nav_share",
    "navValue": "158.260000",
    "navDate": "2026-09-25",
    "rateBp": 81,
    "feeBp": 180,
    "subtotal": 34540,
    "lines": [
     {
      "holderId": "5d0c9a11-2b3c-4d4e-8f50-6a7b8c9d0e11",
      "name": "Jeanne Laborderie",
      "via": null,
      "since": null,
      "baseAmount": 4747800,
      "rateBp": 81,
      "days": 92,
      "amount": 9693
     },
     {
      "holderId": "5d0c9a11-2b3c-4d4e-8f50-6a7b8c9d0e12",
      "name": "Henri Valcourt",
      "via": "Valcourt Holding SAS",
      "since": null,
      "baseAmount": 7422394,
      "rateBp": 81,
      "days": 92,
      "amount": 15154
     },
     {
      "holderId": "5d0c9a11-2b3c-4d4e-8f50-6a7b8c9d0e13",
      "name": "Lise Dorvault",
      "via": null,
      "since": "2026-08-16",
      "baseAmount": 4747800,
      "rateBp": 81,
      "days": 46,
      "amount": 9693
     }
    ]
   },
   {
    "shareClassId": "7c2e4f60-1a2b-4c3d-9e4f-5a6b7c8d9e02",
    "fundName": "1vest Flexible Opportunities 3",
    "fundShortName": "VFO 3",
    "classCode": "A",
    "base": "min_subscriptions_nav",
    "navValue": "128.260000",
    "navDate": "2026-09-30",
    "rateBp": 90,
    "feeBp": 250,
    "subtotal": 21550,
    "lines": [
     {
      "holderId": "5d0c9a11-2b3c-4d4e-8f50-6a7b8c9d0e11",
      "name": "Jeanne Laborderie",
      "via": null,
      "since": null,
      "baseAmount": 7000000,
      "rateBp": 90,
      "days": 92,
      "amount": 15879
     },
     {
      "holderId": "5d0c9a11-2b3c-4d4e-8f50-6a7b8c9d0e12",
      "name": "Henri Valcourt",
      "via": "Valcourt Holding SAS",
      "since": null,
      "baseAmount": 1500000,
      "rateBp": 90,
      "days": 92,
      "amount": 3403
     },
     {
      "holderId": "5d0c9a11-2b3c-4d4e-8f50-6a7b8c9d0e13",
      "name": "Lise Dorvault",
      "via": null,
      "since": "2026-08-16",
      "baseAmount": 2000000,
      "rateBp": 90,
      "days": 46,
      "amount": 2268
     }
    ]
   }
  ],
  "lineCount": 6,
  "vatBp": 2000,
  "vat": 11218,
  "amountWithTax": 67308,
  "invoice": {
   "number": "AP-2026-031",
   "issuer": "firm",
   "mode": "firm_invoice",
   "documentId": "9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c61",
   "receivedAt": "2026-11-28T09:00:00.000Z",
   "receivedBy": "Paul Verdier"
  },
  "approvedAt": null,
  "payment": {
   "ibanEnd": "0042",
   "country": "FR76",
   "verifiedOn": null,
   "vatRegime": "standard"
  },
  "firmName": "Ardéval Patrimoine",
  "threshold": 500000,
  "secondNeeded": false,
  "approvals": {
   "first": null,
   "second": null
  },
  "secondRight": {
   "yours": true,
   "holders": []
  },
  "paid": null,
  "deposit": {
   "read": {
    "number": "AP-2026-031",
    "amount": 67308,
    "vat": 11218,
    "issuer": "Ardéval Patrimoine",
    "addressee": null
   },
   "asRead": {
    "number": true,
    "amount": true
   },
   "numberSeen": null,
   "blocks": [],
   "ours": "AF-2026-T3-0042"
  },
  "agreement": {
   "status": "in_force",
   "startsOn": "2025-02-03",
   "endsOn": null
  },
  "attestation": {
   "year": 2026,
   "status": "sent",
   "signedAt": "2026-01-14T09:00:00.000Z"
  },
  "billing": {
   "state": "to_check",
   "country": "FR",
   "ibanEnd": "0042",
   "iban": "FR7600000000000000000000042",
   "ibanValid": true,
   "sepa": true,
   "elsewhere": false,
   "changedOn": "2026-11-27",
   "verified": null,
   "change": {
    "at": "2026-11-27T10:00:00.000Z",
    "userId": "24054480-2fd7-4672-a51b-437e7fe52dc3",
    "name": "Paul Verdier",
    "civility": "M.",
    "documentId": "9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c62",
    "method": "email_code",
    "asRead": true,
    "read": {
     "accountHolder": "Ardéval Patrimoine",
     "ibanEnd": "0042"
    },
    "previous": {
     "ibanEnd": "0031",
     "country": "FR",
     "verifiedOn": "2025-02-10"
    }
   },
   "refused": null
  }
 }
}

/** A read of `/v1/backoffice/…`: its fixed answer, or 404. */
/**
 * BO-63's read (#437, step 2): three of the fund's lines as its annual report publishes them
 * (`apps/core/src/domain/seed/data/holdings.json`), one corrected by the audit's staff member,
 * and the report's fourth added by hand (D3 v154: its panel deletes it, after a confirmation);
 * the report's document is the audit's own. The first line's English failed (D3 v151, 5), and
 * the report waits, read again, for « Garder » (the import's audited step, #437 step 2c), with
 * D3 v157 and v158's states (step 2f): the corrected line named, the basis read.
 */
READS[`funds/${'9d675f72-3fec-49c4-a04c-f4195305cee5'}/holdings`] = {
  fund: { id: '9d675f72-3fec-49c4-a04c-f4195305cee5', name: '1vest Capital Europe 3', shortName: 'VCE 3' },
  asOf: '2026-06-30',
  items: [
    {
      id: '4b2e8c1a-63d0-4f7a-9e15-2c8a7d3b6f01',
      name: 'Vorudrim',
      weightBp: 240,
      weightBasis: 'nav',
      amount: null,
      sector: "Technologies de l'information",
      country: 'Allemagne',
      // The machine's English failed: « Corriger » shows « Réessayer la traduction » (D3 v151, 5).
      activity: {
        fr: 'Leader mondial dans le développement et la fabrication de systèmes de nanofabrication',
      },
      activityEnByHand: false,
      activityEnBy: null,
      translation: 'failed',
      isCodeName: false,
      asOf: '2026-06-30',
      sourceDocumentId: '6a3f1d20-8b4c-4e59-a7d2-0c1e9f5b3a63',
      sourcePage: 11,
      sourcePageLast: null,
      position: 1,
      importedAt: '2026-11-25T08:00:00.000Z',
      corrected: null,
      added: null,
    },
    {
      id: '4b2e8c1a-63d0-4f7a-9e15-2c8a7d3b6f02',
      name: 'Naraequis Group',
      weightBp: 150,
      weightBasis: 'nav',
      amount: null,
      sector: 'Soins de santé',
      country: 'Royaume-Uni',
      activity: {
        fr: "Services d'éducation spéciale et de soins résidentiels au Royaume-Uni",
        en: 'Special education and residential care services in the United Kingdom',
      },
      activityEnByHand: false,
      activityEnBy: null,
      translation: null,
      isCodeName: false,
      asOf: '2026-06-30',
      sourceDocumentId: '6a3f1d20-8b4c-4e59-a7d2-0c1e9f5b3a63',
      sourcePage: 11,
      sourcePageLast: null,
      position: 2,
      importedAt: '2026-11-25T08:00:00.000Z',
      corrected: { at: '2026-11-30T09:12:00.000Z', by: 'Camille Rochebrune' },
      added: null,
    },
    {
      id: '4b2e8c1a-63d0-4f7a-9e15-2c8a7d3b6f03',
      name: 'Voracland',
      weightBp: 150,
      weightBasis: 'nav',
      amount: null,
      sector: 'Consommation discrétionnaire',
      country: 'Luxembourg',
      activity: {
        fr: 'Leader international des services de réparation, de remplacement et de recalibrage de vitrages automobiles',
        en: 'International leader in automotive glass repair, replacement and recalibration services',
      },
      activityEnByHand: false,
      activityEnBy: null,
      translation: null,
      isCodeName: false,
      asOf: '2026-06-30',
      sourceDocumentId: '6a3f1d20-8b4c-4e59-a7d2-0c1e9f5b3a63',
      sourcePage: 11,
      sourcePageLast: null,
      position: 3,
      importedAt: '2026-11-25T08:00:00.000Z',
      corrected: null,
      added: null,
    },
    {
      id: '4b2e8c1a-63d0-4f7a-9e15-2c8a7d3b6f04',
      name: 'Ravonyx',
      weightBp: 150,
      weightBasis: 'nav',
      amount: null,
      sector: 'Finance',
      country: 'Royaume-Uni',
      activity: {
        fr: "Plateforme d'assurance automobile, habitation et animaux domestiques",
        en: 'Car, home and pet insurance platform',
      },
      activityEnByHand: false,
      activityEnBy: null,
      translation: null,
      isCodeName: false,
      asOf: '2026-06-30',
      sourceDocumentId: '6a3f1d20-8b4c-4e59-a7d2-0c1e9f5b3a63',
      sourcePage: 11,
      sourcePageLast: null,
      position: null,
      importedAt: '2026-12-01T10:05:00.000Z',
      corrected: null,
      added: { at: '2026-12-01T10:05:00.000Z', by: 'Camille Rochebrune' },
    },
  ],
  documents: [
    {
      id: '6a3f1d20-8b4c-4e59-a7d2-0c1e9f5b3a63',
      title: 'Rapport annuel 2026',
      category: 'annual_report',
      periodEnd: '2026-06-30',
      keptAt: '2026-11-25T08:00:00.000Z',
    },
  ],
  reports: [{ asOf: '2026-06-30', basis: 'nav', basisRead: 'nav' }],
  countries: ['Allemagne', 'Luxembourg', 'Royaume-Uni'],
  // The day's readings left (D3 v157, 4: spent, « Lire le document » shuts).
  readings: { cap: 30, reached: false },
  // The report read again (D3 v151, « Vérifier et garder »): its lines as published, one weight
  // read in a chart.
  import: {
    id: '0c7e5a12-4b3d-4f6e-8a9b-1d2c3e4f5a61',
    documentId: '6a3f1d20-8b4c-4e59-a7d2-0c1e9f5b3a63',
    state: 'read',
    startedAt: '2026-12-02T08:00:00.000Z',
    asOf: '2026-06-30',
    // The basis read with its page and words (D3 v158, 1: chosen in advance).
    basis: { basis: 'nav', page: 11, text: 'en % de l’actif net' },
    lines: [
      ['Vorudrim', "Technologies de l'information", 'Allemagne', 240, 'Leader mondial dans le développement et la fabrication de systèmes de nanofabrication', 'weight_chart'],
      ['Naraequis Group', 'Soins de santé', 'Royaume-Uni', 150, "Services d'éducation spéciale et de soins résidentiels au Royaume-Uni", null],
      ['Voracland', 'Consommation discrétionnaire', 'Luxembourg', 150, 'Leader international des services de réparation, de remplacement et de recalibrage de vitrages automobiles', null],
      ['Ravonyx', 'Finance', 'Royaume-Uni', 150, "Plateforme d'assurance automobile, habitation et animaux domestiques", null],
    ].map(([name, sector, country, weightBp, activity, doubt]) => ({
      name,
      sector,
      country,
      weightBp,
      activity,
      page: 11,
      pageLast: null,
      doubt,
    })),
    replaces: {
      count: 4,
      importedAt: '2026-11-25T08:00:00.000Z',
      corrected: 1,
      // The line corrected by hand, named in the warning banner (D3 v157, 1).
      correctedNames: ['Naraequis Group'],
      added: 1,
      // The lines corrected or added by hand, in the table's order (D3 v159, 7).
      retouchedNames: ['Naraequis Group', 'Ravonyx'],
      documentId: '6a3f1d20-8b4c-4e59-a7d2-0c1e9f5b3a63',
    },
  },
}

// BO-83 (#439): the audit's fund is the evergreen one, its « Rachats » drawn.
READS.funds.items[0].liquidity = REDEMPTION_LIQUIDITY
withFundReads(READS)
withUpdateReads(READS)
withRegisterReads(READS)
// BO-42 blocks 1 and 2 (#889).
withOwnershipReads(READS)
withPowersReads(READS)
// BO-70 and BO-71 (#437 step 4, #867).
withDocumentReads(READS)
// BO-32 and BO-34 (lot 6).
withGroupReads(READS)
withRiskReads(READS, { file: '1e49d390-01e7-4071-aaf3-4c033aede325', update: UPDATE_FILE_ID })

export function backofficeRead(path) {
  const body = READS[path.replace(/^\/v1\/backoffice\//, '')]
  return body === undefined ? { status: 404, body: { error: 'not_found' } } : { status: 200, body }
}
