// The daily cap of uploads over a drop zone of the investor's file (#227; D0 v95, DemoLimits): the
// same banner as the partner portal's PAR-32 and PAR-34.

export const investorUploadCapFr = {
  'inv.upload.cap.title': 'Limite du jour atteinte.',
  'inv.upload.cap.body':
    'La démonstration permet 20 dépôts de documents par jour et par compte. Ce fichier n’a pas été envoyé : {{verb}} de nouveau demain.',
  'inv.upload.cap.verb': 'déposez-le',
} as const

export const investorUploadCapEn: Record<keyof typeof investorUploadCapFr, string> = {
  'inv.upload.cap.title': 'Daily limit reached.',
  'inv.upload.cap.body':
    'The demonstration allows 20 document uploads a day per account. This file was not sent: {{verb}} again tomorrow.',
  'inv.upload.cap.verb': 'upload it',
}
