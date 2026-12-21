// INV-65 « Auto-certification fiscale » (investor PRD 10, #573 phase 2): D1 v269 `Fiscalite`, v247
// `FiscaliteEtats`, (suite) v29 (#1069 points 16 to 20), v31 (#1090 points 19 to 21), v46 (#1130).
// Texts as the frames write them; a value in braces is filled by the screen. The form's own texts
// (`form.tax.*`) and the code that signs it follow.
export const investorEntityTaxFr = {
  // The form (`entity-tax-form.ts`).
  'form.tax.title': 'Auto-certification fiscale de l’entité, CRS et FATCA',
  'form.tax.subtitle':
    'Pour {{entity}}. Un seul formulaire pour les deux échanges d’informations fiscales.',
  'form.tax.document_title': 'Auto-certification fiscale, {{entity}}',
  'form.tax.issued': 'Établi le {{date}}',
  'form.tax.running': 'Auto-certification fiscale, {{entity}}',
  'form.tax.residence': 'Résidence fiscale de l’entité',
  'form.tax.no_tin.not_issued': 'Pas de numéro : ce pays n’attribue pas de numéro fiscal.',
  'form.tax.no_tin.cannot_obtain': 'Pas de numéro : l’entité ne peut pas en obtenir un.',
  'form.tax.no_tin.not_required':
    'Pas de numéro : ce pays ne demande pas ce numéro pour l’échange d’informations.',
  'form.tax.no_tin.why': 'Pourquoi : {{text}}',
  'form.tax.status': 'Statut de l’entité',
  'form.tax.us': 'Entité américaine',
  'form.tax.us.no': 'Non',
  'form.tax.status.label': 'Statut',
  'form.tax.status.financial_institution': 'Institution financière',
  'form.tax.status.active_nfe': 'Entité non financière active',
  'form.tax.status.passive_nfe': 'Entité non financière passive',
  'form.tax.giin': 'GIIN',
  'form.tax.controlling': 'Personnes qui contrôlent l’entité',
  'form.tax.controlling.name': 'Personne',
  'form.tax.controlling.country': 'Résidence fiscale',
  'form.tax.controlling.number': 'Numéro fiscal',
  'form.tax.certification': 'Certification',
  'form.tax.certification.text':
    'Le signataire, représentant légal de l’entité, certifie que les informations de ce formulaire sont exactes et complètes, et s’engage à signaler tout changement dans les trente jours.',
  'form.tax.signature': 'Signature',
  'form.tax.signature.pending':
    'Signature électronique par code reçu par e-mail ou par la biométrie du téléphone, par le représentant légal.',
  'form.tax.signature.done': 'Signé électroniquement par {{name}} le {{date}} à {{time}}.',
  // The code that signs the form: no answer, no entity's name (foundations 12).
  'email.tax_form_code.subject': 'Votre code de signature',
  'email.tax_form_code.body':
    'Vous venez de demander un code pour signer un formulaire dans votre espace investisseur, le {{date}} à {{time}}.\n\nVotre code : {{code}}. Il est valable {{validMinutes}} minutes. Saisissez-le dans votre espace, il ne vous sera jamais demandé par téléphone.',
  // « Demander un rappel »: the message of the request to the team's 1vest contact (INV-105).
  'inv.et.callback.message':
    'Demande de rappel : entité américaine, auto-certification fiscale. Le parcours en ligne s’arrête pour elle.',
  // The audit log's lines (BO-91).
  'bo.audit.action.entity_file.tax_status_confirmed': 'Statut fiscal de l’entité confirmé',
  'bo.audit.action.entity_file.tax_status_reopened':
    'Statut fiscal de l’entité remis en proposition',
  'bo.audit.action.entity_file.tax_form_sent': 'Auto-certification fiscale envoyée pour signature',
  'bo.audit.action.entity_file.tax_form_cancelled': 'Envoi de l’auto-certification fiscale annulé',
  'bo.audit.action.entity_file.tax_form_reopened':
    'Auto-certification fiscale à signer de nouveau après une réponse changée',
  'bo.audit.action.entity_file.tax_code_sent':
    'Code de signature de l’auto-certification fiscale envoyé',
  'bo.audit.action.entity_file.tax_form_signed': 'Auto-certification fiscale signée',
} as const

export const investorEntityTaxEn: Record<keyof typeof investorEntityTaxFr, string> = {
  'form.tax.title': 'Tax self-certification of the entity, CRS and FATCA',
  'form.tax.subtitle': 'For {{entity}}. One form for both exchanges of tax information.',
  'form.tax.document_title': 'Tax self-certification, {{entity}}',
  'form.tax.issued': 'Issued on {{date}}',
  'form.tax.running': 'Tax self-certification, {{entity}}',
  'form.tax.residence': 'Tax residence of the entity',
  'form.tax.no_tin.not_issued': 'No number: this country does not issue tax numbers.',
  'form.tax.no_tin.cannot_obtain': 'No number: the entity cannot obtain one.',
  'form.tax.no_tin.not_required':
    'No number: this country does not require it for the exchange of information.',
  'form.tax.no_tin.why': 'Why: {{text}}',
  'form.tax.status': 'Status of the entity',
  'form.tax.us': 'US entity',
  'form.tax.us.no': 'No',
  'form.tax.status.label': 'Status',
  'form.tax.status.financial_institution': 'Financial institution',
  'form.tax.status.active_nfe': 'Active non-financial entity',
  'form.tax.status.passive_nfe': 'Passive non-financial entity',
  'form.tax.giin': 'GIIN',
  'form.tax.controlling': 'Persons who control the entity',
  'form.tax.controlling.name': 'Person',
  'form.tax.controlling.country': 'Tax residence',
  'form.tax.controlling.number': 'Tax number',
  'form.tax.certification': 'Certification',
  'form.tax.certification.text':
    'The signatory, legal representative of the entity, certifies that the information in this form is accurate and complete, and undertakes to report any change within thirty days.',
  'form.tax.signature': 'Signature',
  'form.tax.signature.pending':
    'Electronic signature by a code received by e-mail or by the phone’s biometrics, by the legal representative.',
  'form.tax.signature.done': 'Signed electronically by {{name}} on {{date}} at {{time}}.',
  'email.tax_form_code.subject': 'Your signature code',
  'email.tax_form_code.body':
    'You have just asked for a code to sign a form in your investor space, on {{date}} at {{time}}.\n\nYour code: {{code}}. It is valid for {{validMinutes}} minutes. Enter it in your space; you will never be asked for it by phone.',
  'inv.et.callback.message':
    'Callback request: US entity, tax self-certification. The online journey stops for it.',
  'bo.audit.action.entity_file.tax_status_confirmed': 'Tax status of the entity confirmed',
  'bo.audit.action.entity_file.tax_status_reopened': 'Tax status of the entity proposed again',
  'bo.audit.action.entity_file.tax_form_sent': 'Tax self-certification sent for signature',
  'bo.audit.action.entity_file.tax_form_cancelled':
    'Sending of the tax self-certification cancelled',
  'bo.audit.action.entity_file.tax_form_reopened':
    'Tax self-certification to sign again after an answer changed',
  'bo.audit.action.entity_file.tax_code_sent': 'Signature code of the tax self-certification sent',
  'bo.audit.action.entity_file.tax_form_signed': 'Tax self-certification signed',
}
