import type { Texts } from '@/lib/text'

/**
 * INV-26's « À savoir avant de confirmer » (D1 v236 `Rachat`, `RachatConfirmer`): the tax
 * advantage a recent subscription may lose, the fund's cap, and the other rules after a death or
 * a disability. « écrivez-nous » opens « Aide et contact » (INV-105; #589).
 */
export function RedemptionKnow({
  x,
  recent,
  capBp,
}: {
  x: Texts
  recent: boolean
  capBp: number | null
}) {
  return (
    <section className="iv-box inv-rach-box" aria-labelledby="h-know">
      <h2 className="iv-t-headline" id="h-know">
        {x.say('inv.rach.know.title')}
      </h2>
      <ul className="iv-t-subhead inv-rach-know">
        {recent && <li>{x.say('inv.rach.know.tax')}</li>}
        {capBp != null && <li>{x.say('inv.rach.know.cap', { cap: x.rate(capBp) })}</li>}
        <li>
          {x.say('inv.rach.know.death')}
          <a className="iv-link" href="/profil/aide">
            {x.say('inv.rach.know.write')}
          </a>
          {x.say('inv.rach.know.after')}
        </li>
      </ul>
    </section>
  )
}
