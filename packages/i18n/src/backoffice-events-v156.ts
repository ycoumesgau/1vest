// BO-82's further states as D3 v156 draws them (`BO-82-echeance-etats-suite`, #509, lot 7,
// #439): an assembly before its day, or on its day, or without a convocation; a date with no
// notice filed.

export const boEventsV156Fr = {
  'bo.ev.track.upcoming': 'Réunion à venir',
  'bo.ev.track.upcoming.meta': 'Le {{date}}, dans {{n}} jours',
  'bo.ev.track.upcoming.meta.one': 'Le {{date}}, dans 1 jour',
  'bo.ev.convoked.note.noNotice':
    'Ceux qui détiennent le fonds. L’assemblée est dans le calendrier de chacun, sans convocation : aucune n’a été déposée.',
  'bo.ev.convoked.note.held.noNotice':
    'Ceux qui détiennent le fonds. L’assemblée est « Tenue » dans le calendrier de chacun, sans convocation : aucune n’a été déposée.',
  'bo.ev.hold.text.today':
    'L’assemblée a lieu aujourd’hui. « Marquer comme tenue » clôt l’échéance : elle passe à « Tenue » dans le calendrier des porteurs. Une assemblée n’a ni montant ni paiement.',
  'bo.ev.notice.none': 'Aucun',
  'bo.ev.read.documents.none': 'Aucun avis',
}

export const boEventsV156En: Record<keyof typeof boEventsV156Fr, string> = {
  'bo.ev.track.upcoming': 'Meeting to come',
  'bo.ev.track.upcoming.meta': 'On {{date}}, in {{n}} days',
  'bo.ev.track.upcoming.meta.one': 'On {{date}}, in 1 day',
  'bo.ev.convoked.note.noNotice':
    'Those who hold the fund. The meeting is in each one’s calendar, without a convocation: none was filed.',
  'bo.ev.convoked.note.held.noNotice':
    'Those who hold the fund. The meeting is « Held » in each one’s calendar, without a convocation: none was filed.',
  'bo.ev.hold.text.today':
    'The meeting takes place today. « Mark as held » closes the date: it becomes « Held » in the holders’ calendar. A meeting has no amount and no payment.',
  'bo.ev.notice.none': 'None',
  'bo.ev.read.documents.none': 'No notice',
}
