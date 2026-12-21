// INV-66 « Origine des fonds et compte » (investor PRD 10, #573 phase 2): D1 v269 `OrigineFonds`,
// `OrigineFondsEtats`, (suite) v29 (#1069 points 22 to 25), v46 (#1131). Core's own texts; the
// page's follow in `investor-entity-funds-page.ts`.
export const investorEntityFundsFr = {
  // « Demander un rappel »: the message of the request to the team's 1vest contact (INV-105).
  'inv.eo.callback.message':
    'Demande de rappel : compte de l’entité hors de l’Espace économique européen, origine des fonds. Le parcours en ligne s’arrête pour ce compte.',
  // The audit log's lines (BO-91).
  'bo.audit.action.entity_file.funds_saved': 'Origine des fonds enregistrée',
  'bo.audit.action.entity_file.funds_account_saved': 'Compte de l’entité enregistré',
  'bo.audit.action.entity_file.funds_piece_withdrawn': 'Pièce de l’origine des fonds retirée',
}

export const investorEntityFundsEn: Record<keyof typeof investorEntityFundsFr, string> = {
  'inv.eo.callback.message':
    'Callback request: entity account outside the European Economic Area, source of funds. The online journey stops for this account.',
  'bo.audit.action.entity_file.funds_saved': 'Source of funds saved',
  'bo.audit.action.entity_file.funds_account_saved': 'Account of the entity saved',
  'bo.audit.action.entity_file.funds_piece_withdrawn': 'Source of funds document withdrawn',
}
