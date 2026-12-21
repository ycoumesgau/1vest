import {
  linkAgenda,
  linkAgendaState,
  openAgenda,
  previewAgenda,
  renewAgenda,
} from '@/lib/agenda-actions'

/** « Ajouter à mon agenda »'s calls, as server actions (`lib/agenda-actions`): INV-25 and INV-27. */
export const AGENDA = {
  open: openAgenda,
  preview: previewAgenda,
  renew: renewAgenda,
  link: linkAgenda,
  linkState: linkAgendaState,
}
