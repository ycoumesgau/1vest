import { Icon, IllustrationSlot } from '@1vest/ui'
import { Journey } from '@/components/journey'
import { loadFileStep } from '@/lib/file-context'
import { dataOf } from '@/lib/file-step'
import { journeySteps, journeyTexts, nextOf } from '@/lib/journey'
import { sayer } from '@/lib/text'

const AT_HAND = [
  ['id-card', 'inv.file.start.hand.id'],
  ['home', 'inv.file.start.hand.home'],
  ['bank', 'inv.file.start.hand.bank'],
  ['document', 'inv.file.start.hand.tax'],
] as const

const BOXES = [
  ['time', 'inv.file.start.time', 'inv.file.start.time.text'],
  ['why', 'inv.file.start.why', 'inv.file.start.why.text'],
] as const

/**
 * INV-40 « Avant de commencer » (D1 `AvantDeCommencer`, `AvantDeCommencerDossier`): no field;
 * what to have at hand, the time it takes and that everything is saved, why the information is
 * asked and who reads it, then the test of the direct channel, or, for the file on its own,
 * what follows (the test comes with the first order; who follows the file, an adviser or our
 * teams only, `AvantDeCommencerDossierSeul`). « Commencer » leads to the identity.
 */
export async function StartStep({ id }: { id?: string }) {
  const x = await sayer()
  const { flow, file, owner } = await loadFileStep(id)
  // Without an adviser (D1 `AvantDeCommencerDossierSeul`), nobody follows the file but our teams.
  const civility = dataOf(file.blocks, 'identity').civility ?? owner?.person?.civility
  const alone = owner?.adviserFirmId
    ? 'inv.file.start.next.text'
    : civility === 'Mme'
      ? 'inv.file.start.next.alone.f'
      : 'inv.file.start.next.alone.m'
  const last =
    flow === 'dossier'
      ? (['next', 'inv.file.start.next', alone] as const)
      : (['test', 'inv.file.start.test', 'inv.file.start.test.text'] as const)
  return (
    <Journey
      steps={journeySteps(id ?? '', 'avant-de-commencer', x, flow)}
      next={{
        href: nextOf(id ?? '', 'avant-de-commencer', flow),
        label: x.say('inv.file.start.go'),
      }}
      texts={journeyTexts(x, flow)}
      locale={x.l}
    >
      <div className="inv-journey-body inv-top">
        <div className="iv-illuhead">
          <IllustrationSlot size="md" />
          <h1 className="iv-t-title-2">{x.say('inv.file.start.title')}</h1>
          <p>{x.say('inv.file.start.lead')}</p>
        </div>
        <div className="inv-file-start">
          <section className="iv-box inv-stack inv-gap12" aria-labelledby="inv-start-hand">
            <h2 className="iv-t-headline" id="inv-start-hand">
              {x.say('inv.file.start.hand')}
            </h2>
            <ul className="inv-invite-needs">
              {AT_HAND.map(([icon, key]) => (
                <li key={key} className="iv-hstack">
                  <Icon name={icon} />
                  <span className="iv-t-subhead">{x.say(key)}</span>
                </li>
              ))}
            </ul>
          </section>
          {[...BOXES, last].map(([slug, title, text]) => (
            <section
              key={slug}
              className="iv-box inv-stack inv-gap8"
              aria-labelledby={`inv-start-${slug}`}
            >
              <h2 className="iv-t-headline" id={`inv-start-${slug}`}>
                {x.say(title)}
              </h2>
              <p className="iv-t-subhead">{x.say(text)}</p>
            </section>
          ))}
        </div>
      </div>
    </Journey>
  )
}
