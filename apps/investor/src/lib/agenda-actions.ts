'use server'

import { agendaCalls } from '@1vest/portal/agenda/server'

/**
 * « Ajouter à mon agenda » (lot 7, #439 step 1c): the window's calls to `core`, with the
 * session (`packages/portal/src/agenda`). Each is a server action: its arguments come from the
 * browser, and `agendaCalls` checks them.
 */
const calls = agendaCalls('investor')

export async function openAgenda() {
  return calls.open()
}

export async function previewAgenda(locale: 'fr' | 'en') {
  return calls.preview(locale)
}

export async function renewAgenda() {
  return calls.renew()
}

export async function linkAgenda() {
  return calls.link()
}

export async function linkAgendaState(id: string) {
  return calls.linkState(id)
}
