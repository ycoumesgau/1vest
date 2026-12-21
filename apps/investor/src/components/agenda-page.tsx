import { AgendaPage } from '@1vest/portal/agenda'
import { agendaPlace } from '@1vest/portal/agenda/server'
import { AGENDA } from '@/lib/agenda'
import { holderId } from '@/lib/core'
import { sayer } from '@/lib/text'

/**
 * « Ajouter à mon agenda » as a page (D1 v236 `MCalendrierAgenda*`): where the button of INV-27
 * and INV-25 leads on a phone, under Portefeuille or Engagements (`back`, its calendar). An LP
 * team's holds every entity it follows (`CalendrierAgendaInstit`). From INV-25, it goes back to
 * the event (`fromEvent`), with the window's « Retour »: D1 draws the page from INV-27 only.
 */
export async function AgendaScreen({ back, fromEvent }: { back: string; fromEvent: boolean }) {
  const [x, place, own] = await Promise.all([sayer(), agendaPlace('investor'), holderId()])
  return (
    <AgendaPage
      audience="investor"
      base={place.base}
      device={place.device}
      group={!own}
      actions={AGENDA}
      back={back}
      backLabel={x.say(fromEvent ? 'agenda.back' : 'inv.ev.crumb.calendar')}
      locale={x.l}
    />
  )
}
