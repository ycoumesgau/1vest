import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { keys } from '@1vest/i18n'
import { describe, expect, it } from 'vitest'
import { STAFF_RIGHTS, type StaffRole } from '../access/policy'
import { DEMO_PROFILES } from '../auth/demo'
import { QUESTIONS } from '../institutional/entity-tax-rules'
import { type Answers, assess, type Regime } from '../suitability/appropriateness'
import { JOURNEYS, OFFERED } from './journeys'
import { fillIn } from './run-file'
import { J7_TAX_EXAMPLE, QUESTION_FIELD, RUN_CLIENT, stepsOf } from './steps'

/**
 * The steps of the offered journeys (PRD 50, step G3): as many as the owner validated, each in a
 * demo profile of its application, opening a page that exists there, validated by pages that
 * exist there, with its texts in both languages.
 */
const APPS = join(__dirname, '../../../..')

/**
 * Every built page of an application as a pathname pattern: route groups dropped, `[id]` a
 * segment. A page still « à venir » (`SoonPage`) is none: a journey never leads there (PRD 3 [D]).
 */
function pagesOf(app: string, only?: string): RegExp[] {
  const root = only ? join(APPS, app, 'src/app', only) : join(APPS, app, 'src/app')
  if (!existsSync(root)) return []
  const found: RegExp[] = []
  const walk = (dir: string, path: string[]) => {
    for (const name of readdirSync(dir)) {
      const full = join(dir, name)
      if (statSync(full).isDirectory()) {
        if (name.startsWith('_') || name.startsWith('@')) continue
        walk(full, /^\(.*\)$/.test(name) ? path : [...path, name])
      } else if (name === 'page.tsx' && !readFileSync(full, 'utf8').includes('SoonPage')) {
        const source = path.map((s) => (/^\[.*\]$/.test(s) ? '[^/]+' : s)).join('/')
        found.push(new RegExp(`^/${source}$`))
      }
    }
  }
  walk(root, [])
  return found
}

/** An application's own sources, where a selector of its pages names an id or a value. */
const sourceOf = (app: string) => {
  const root = join(APPS, app, 'src')
  return readdirSync(root, { recursive: true })
    .map(String)
    .filter((f) => f.endsWith('.tsx'))
    .map((f) => readFileSync(join(root, f), 'utf8'))
    .join('\n')
}
const sources = {
  investor: sourceOf('investor'),
  partner: sourceOf('partner'),
  backoffice: sourceOf('backoffice'),
}

const offered = JOURNEYS.filter((j) => OFFERED.has(j.id))
const pages = {
  investor: pagesOf('investor'),
  partner: pagesOf('partner'),
  backoffice: pagesOf('backoffice'),
}
/** The pages of a tunnel (`(parcours)`, `(tunnel)`): forms that leave the space, never an exploration's step. */
const tunnelsOf = (app: string) => ['(parcours)', '(tunnel)'].flatMap((g) => pagesOf(app, g))
const tunnels = {
  investor: tunnelsOf('investor'),
  partner: tunnelsOf('partner'),
  backoffice: tunnelsOf('backoffice'),
}

it('knows the tunnels of the apps that have some', () => {
  expect(tunnels.investor.length).toBeGreaterThan(0)
  expect(tunnels.partner.length).toBeGreaterThan(0)
})
/** A page's pattern turned into a pathname, an id where a segment is free. */
const sample = (page: RegExp) =>
  page.source.slice(1, -1).replaceAll('\\/', '/').replaceAll('[^/]+', 'a1b2c3')
/** A reach that names one page (a file of the seed), as that pathname; null otherwise. */
const literal = (reach: RegExp) => {
  const path = reach.source.slice(1, -1).replaceAll('\\/', '/')
  return reach.source.startsWith('^') && reach.source.endsWith('$') && /^[/a-z0-9-]+$/.test(path)
    ? path
    : null
}
/** A reach that names a few pages of the seed (`^(?:a|b)$`), each as its pathname. */
const literals = (reach: RegExp) => {
  const one = literal(reach)
  if (one !== null) return [one]
  const some =
    /^\^\(\?:(.*)\)\$$/
      .exec(reach.source)?.[1]
      ?.split('|')
      .map((p) => p.replaceAll('\\/', '/')) ?? []
  return some.every((p) => /^[/a-z0-9-]+$/.test(p)) ? some : []
}
/** The kit's sources, where a step's selector must name a class the kit draws. */
const KIT = join(APPS, '../packages/ui/src')
const kitSource = readdirSync(KIT, { recursive: true })
  .map(String)
  .filter((f) => f.endsWith('.tsx'))
  .map((f) => readFileSync(join(KIT, f), 'utf8'))
  .join('\n')

/**
 * An id or an attribute's exact value a selector names, but a run's id `core` fills in
 * (`stepsFor`, the tokens `JourneyStep.file` lists): a typo (`:holdr`) is caught.
 */
const RUN_IDS =
  /#[a-z0-9-]+|(?<![$*^~|])="(?!:(?:holder|order|hit|file|intro|redemption|event|statement)")[^"]+"/g

describe('the steps of the offered journeys', () => {
  it('offers every exploration, X3 once « Équipe » (INV-72) is built', () => {
    expect(offered.map((j) => j.id)).toEqual([
      'X1',
      'X2',
      'X3',
      'X4',
      'X5',
      'X6',
      'X7',
      'X8',
      'J1',
      'J2',
      'J3',
      'J4',
      'J5',
      'J6',
      'J7',
      'J8',
      'J9',
      'J10',
    ])
  })

  for (const j of offered)
    for (const e of j.entries)
      it(`${j.id} from ${e.id}: as many steps as validated, each where it can be played`, () => {
        const steps = stepsOf(j.id, e.id)
        expect(steps.length).toBe(j.steps)
        // A journey to play's file, its ids as a free segment of the pages.
        const ids = {
          holder: 'a1b2c3',
          order: 'a1b2c3',
          hit: 'a1b2c3',
          file: 'a1b2c3',
          intro: 'a1b2c3',
          redemption: 'a1b2c3',
          event: 'a1b2c3',
          statement: 'a1b2c3',
        }
        for (const [n, step] of steps.entries()) {
          const s = { ...step, at: fillIn(step.at, ids), reach: fillIn(step.reach, ids) }
          const where = `${j.id} ${e.id} step ${n + 1}`
          // The file's client is no demo profile: an investor, entered by the mailbox.
          const profile = DEMO_PROFILES.find((p) => p.persona.key === s.profile)
          expect(s.profile === RUN_CLIENT ? 'investor' : profile?.audience, where).toBe(s.app)
          for (const example of step.examples ?? []) {
            // A text the example types is a key in both languages (rule 1), said by the portal.
            for (const v of Object.values(example.fields ?? {}))
              if (typeof v === 'string' && v.startsWith('t:'))
                expect((keys as readonly string[]).includes(v.slice(2)), `${where}: ${v}`).toBe(
                  true,
                )
              else if (typeof v === 'string' && /\p{L}{2,}[ ’]+\p{L}{2,}[ ’]+\p{L}/u.test(v))
                expect(v, where).toMatch(/^t:/)
            const shown = new RegExp(fillIn(example.page, ids))
            const exact = literal(shown)
            expect(
              pages[s.app].some((p) => shown.test(sample(p)) || (exact !== null && p.test(exact))),
              `${where}: ${example.page}`,
            ).toBe(true)
          }
          // A page that opens on a tab keeps its query (`?onglet=fonds`).
          expect(
            pages[s.app].some((p) => p.test(s.at.split('?')[0] ?? '')),
            `${where}: ${s.at}`,
          ).toBe(true)
          const reach = new RegExp(s.reach)
          const named = literals(reach)
          expect(
            pages[s.app].some((p) => reach.test(sample(p)) || named.some((n) => p.test(n))),
            `${where}: ${s.reach}`,
          ).toBe(true)
          // An exploration only reads: no step of it is validated by a form that creates
          // (« Nouveau client » took X4's step 3, and left the visitor in a form, 8 December).
          if (j.kind === 'explore')
            for (const form of tunnels[s.app].map(sample))
              expect(reach.test(form), `${where}: ${form}`).toBe(false)
          // Alternatives by priority (` || `): a class the kit draws, an id or an attribute's
          // exact value the application's sources write (a partial one, `$=` or `*=`, is built
          // from data: the seed's id, a tab's key; so is a run's id, `:holder`, filled by `core`).
          for (const selector of [s.shows, s.clicks, s.points].filter(Boolean))
            for (const one of String(selector).split(' || ')) {
              for (const name of one.match(/\.iv-[a-z_-]+/g) ?? [])
                expect(kitSource.includes(name.slice(1)), `${where}: ${name}`).toBe(true)
              // A class of the application's own (J8's `.bo-ev__go`), written by its sources.
              for (const name of one.match(/\.(?!iv-)[a-z][a-z0-9_-]*/g) ?? [])
                expect(sources[s.app].includes(name.slice(1)), `${where}: ${name}`).toBe(true)
              // An attribute it reads, by name, written by the application (`data-remind`) or
              // by the kit (BO-42's `data-undecided`).
              for (const [, attribute = ''] of one.matchAll(/\[([a-z][a-z-]*)/g))
                expect(
                  sources[s.app].includes(attribute) || kitSource.includes(attribute),
                  `${where}: [${attribute}]`,
                ).toBe(true)
              for (const name of one.match(RUN_IDS) ?? [])
                expect(
                  sources[s.app].includes(name.startsWith('#') ? name.slice(1) : name.slice(2, -1)),
                  `${where}: ${name}`,
                ).toBe(true)
            }
        }
      })

  // X2's back office: no question proposed (D3 v152); the bubble on the field, as the kit draws
  // it typed or dictated (`packages/portal/src/guide/journey.dom.test.tsx` renders both).
  it('points X2’s question in the back office at the question field', () => {
    expect(QUESTION_FIELD).toBe('.iv-chat__composer input, .iv-chat__composer textarea')
    expect(stepsOf('X2', 'backoffice')[1]?.points).toBe(QUESTION_FIELD)
  })

  // J9's PAR-62: the guide points at the first alternative the page shows. « Voir seulement les N
  // sans revue » stays drawn once followed, so it comes after what it opens, or the bubble never
  // leaves it (the third replay of 8 December).
  it('walks J9’s attestation through its states, each to its next gesture', () => {
    const alternatives = (stepsOf('J9', 'middle')[2]?.points ?? '').split(' || ')
    const FORM = 'main form button[type="submit"]'
    const ONLY = '.par-attest__only'
    const ALL = '[data-only] thead input[type="checkbox"]'
    const BULK = '.par-attest__bulk button[type="submit"]'
    // Its third step, the summary: no form, the code, then « Signer et envoyer » once typed.
    const SIGNED = '.par-attest__actions .iv-button--primary:not([aria-disabled="true"])'
    const CODE = '.iv-otp input'
    // What each state of the page shows, in the order the visitor meets them.
    const states: [shown: string[], expected: string][] = [
      [[FORM, ONLY], ONLY],
      [[FORM, ONLY, ALL], ALL],
      [[FORM, ONLY, ALL, BULK], BULK],
      [[FORM], FORM],
      [[CODE], CODE],
      [[CODE, SIGNED], SIGNED],
    ]
    for (const [shown, expected] of states)
      expect(alternatives.find((a) => shown.includes(a))).toBe(expected)
  })

  // J5 after #1023: filled, the bubble left BO-83's run for the menu; the client, landed on her
  // home page, went between `/` and her portfolio (the fourth replay of 8 December).
  it('walks J5’s redemption through its pages, each to its next gesture', () => {
    const first = (points: string | undefined, shown: string[]) =>
      (points ?? '').split(' || ').find((a) => shown.includes(a))
    // BO-83, from either entry: the redemptions' « Centraliser maintenant », then the run's button;
    // locked (`type="button"`) while the NAV typed is not one, nothing of the step is pointed.
    const CENTRALISE = 'a.iv-button--primary[href^="/operations/rachats/centraliser"]'
    const RUN = 'form.iv-run__go button[type="submit"]'
    const LOCKED = 'form.iv-run__go button[type="button"]'
    for (const entry of ['client', 'adviser'])
      expect(
        [[CENTRALISE], [RUN], [LOCKED]].map((shown) =>
          first(stepsOf('J5', entry)[2]?.points, shown),
        ),
        entry,
      ).toEqual([CENTRALISE, RUN, undefined])
    // The client of the adviser's entry: her portfolio's line, then her request's row, which the
    // run names (`:redemption`), not any other; each page on her way reached by the step.
    const step = stepsOf('J5', 'adviser')[1]
    const LINE = 'a.iv-rowlink[href^="/portefeuille/"]:not([href*="/rachats/"])'
    const OWN = 'a[href$="/rachats/:redemption"]'
    const OTHER = 'a[href^="/portefeuille/rachats/"]'
    expect([[LINE], [LINE, OWN], [LINE, OTHER]].map((shown) => first(step?.points, shown))).toEqual(
      [LINE, OWN, LINE],
    )
    const reach = new RegExp(step?.reach ?? '$^')
    expect(
      ['/', '/portefeuille', '/portefeuille/f1', '/portefeuille/rachats/:redemption'].map((p) =>
        reach.test(p),
      ),
    ).toEqual([true, true, true, true])
  })

  // J4 after #1028: the invitation accepted, the bubble had nowhere to go (the fifth replay).
  it('walks J4’s last step to her subscriptions shown, at the invitation or after it', () => {
    const first = (shown: string[]) =>
      (stepsOf('J4', 'client')[3]?.points ?? '').split(' || ').find((a) => shown.includes(a))
    const SWITCH = '.inv-switch-lead input[role="switch"]:not(:checked)'
    const ACCEPT = '.inv-firminv-buttons .iv-button--primary'
    const PROFILE = 'body:has(.inv-firminv-accepted) a[href="/profil"]'
    // The invitation, its switch off, then on; accepted with it off; « Mon conseiller », off.
    expect([[SWITCH, ACCEPT], [ACCEPT], [PROFILE], [SWITCH]].map(first)).toEqual([
      SWITCH,
      ACCEPT,
      PROFILE,
      SWITCH,
    ])
  })

  // J10 after #1028: the code typed, the bubble stayed on it, never on « Envoyer ».
  it('walks J10’s update to its code, then to « Envoyer » once the code is typed', () => {
    const first = (shown: string[]) =>
      (stepsOf('J10', 'adviser')[2]?.points ?? '').split(' || ').find((a) => shown.includes(a))
    const CODE = '#u-code input'
    // A locked kit `Button` carries `aria-disabled="true"` (the code not whole yet).
    const SEND = '#u-code .iv-button--primary:not([aria-disabled="true"])'
    expect([[CODE], [SEND, CODE]].map(first)).toEqual([CODE, SEND])
  })

  // INV-55 after #1030: no way named on the signature page, no bubble (J1). The kit's markup is
  // `packages/ui/src/signing.dom.test.tsx`'s.
  it('walks INV-55’s signature to « Signer », from the documents to read to the code', () => {
    const SIGN = '.iv-sign__code ~ .iv-button:not([aria-disabled="true"])'
    const CODE = '.iv-sign__code input'
    const GO = '.iv-sign__go .iv-button'
    const first = (points: string | undefined, shown: string[]) =>
      (points ?? '').split(' || ').find((a) => shown.includes(a))
    for (const points of [stepsOf('J1', 'adviser')[3]?.points, stepsOf('J3', 'client')[3]?.points])
      expect([[GO], [CODE], [CODE, SIGN]].map((shown) => first(points, shown))).toEqual([
        GO,
        CODE,
        SIGN,
      ])
  })

  // INV-48, the file's summary: its gesture is on that page only, the others led as without one
  // (J2, J3, the replay after #1032; the order is `recap.dom.test.tsx`'s). Compliance: BO-40, where
  // a file sent or updated is listed by its task (BO-45 lists only files with a review date).
  it('walks the summary to its code, and BO-40 to the run’s file', () => {
    const RECAP = [
      '.inv-recap .iv-confirm .iv-box__foot > .iv-button:first-child',
      '.inv-recap .iv-confirm:has(.iv-badge--info) .iv-box__foot > .iv-button',
      '#inv-recap-certify:not(:checked)',
      'body:has(#inv-recap-certify:checked) .iv-journey__next:not([aria-disabled="true"])',
      '.iv-sign__code + div > .iv-button:not([aria-disabled="true"])',
      '.iv-sign__code input',
    ]
    // The same selectors as the page's test, which finds each on the summary.
    const recap = readFileSync(
      join(APPS, 'investor/src/components/file/recap.dom.test.tsx'),
      'utf8',
    )
    expect(RECAP.filter((s) => !recap.includes(`'${s}'`))).toEqual([])
    const REVIEW = [
      'a[href$="/conformite/dossiers/:file"]',
      'form:has(input[name="to"][value$="/conformite/dossiers/:file"]) .iv-button',
      'form:has(input[name="action"][value="validate_block"]) button[type="submit"]',
      '.iv-review__decide button[value="accept"]',
      '.iv-review__item[data-open]:not([aria-current])',
      '.iv-apptab:not([aria-current]):has(.iv-apptab__count--todo)',
      '.iv-apptab[href*="onglet=decision"]:not([aria-current])',
    ]
    const of = (j: string, e: string, file: string) =>
      stepsOf(j, e)
        .find((s) => s.file === file)
        ?.points?.split(' || ')
    expect([of('J2', 'adviser', 'submitted'), of('J3', 'client', 'submitted')]).toEqual([
      RECAP,
      RECAP,
    ])
    expect([
      of('J2', 'adviser', 'decided'),
      of('J3', 'client', 'decided'),
      of('J10', 'adviser', 'renewed'),
    ]).toEqual([REVIEW, REVIEW, REVIEW])
    const at = (j: string, e: string, file: string) =>
      stepsOf(j, e).find((s) => s.file === file)?.at
    expect([
      at('J2', 'adviser', 'decided'),
      at('J3', 'client', 'decided'),
      at('J10', 'adviser', 'renewed'),
    ]).toEqual(['/conformite', '/conformite', '/conformite'])
    // What the queue writes for a file's task: « Ouvrir », a link to the file or the form that
    // takes the task, its page in a hidden `to` (BO-40's `TaskTable`; the page is `taskSubject`'s,
    // `subjects.test.ts`).
    const bo = (f: string) => readFileSync(join(APPS, 'backoffice/src', f), 'utf8')
    expect(bo('app/(espace)/_parts/tasks.tsx').includes('name="to" value={href}')).toBe(true)
    // And BO-41's: a block's « Valider le bloc », a piece's « Accepter » (`update-parts.tsx`,
    // `parts.tsx`), its tabs by `?onglet=` with the work left marked (`page.tsx`).
    const file = (f: string) => bo(`app/(espace)/conformite/dossiers/[id]/${f}`)
    expect([
      file('update-parts.tsx').includes('name="action" value="validate_block"'),
      // The pieces' way is walked on `Pieces` itself, with the same selectors (`guide-way.dom.test`).
      REVIEW.slice(3, 5).every((one) => file('guide-way.dom.test.ts').includes(`'${one}'`)),
      file('page.tsx').includes('href: `${base}?onglet=${t}${keep}`'),
      file('page.tsx').includes('{ count: openPieces.length, todo: true }'),
    ]).toEqual([true, true, true, true])
  })

  // INV-51 from the client: the tax regime is hers alone; with no example, the page had no
  // gesture (J1, the replay after #1028). The radio's value is `tax-choice.dom.test.tsx`'s.
  it('answers INV-51’s tax regime by example wherever a client reaches it', () => {
    const answers = (j: string, e: string, n: number) =>
      (stepsOf(j, e)[n]?.examples ?? [])
        .filter((x) => new RegExp(fillIn(x.page, { order: 'o1' })).test('/souscrire/o1/montant'))
        .map((x) => x.fields?.taxRegime)
    expect([answers('J1', 'adviser', 3), answers('J3', 'client', 3)]).toEqual([['no'], ['no']])
  })

  // INV-41: neither the identity block nor the piece answers « Avez-vous une autre nationalité ? »;
  // unanswered, « Continuer » stayed locked (J2, J3, the replay after #1028).
  it('answers INV-41’s other nationality by example wherever a client fills her identity', () => {
    const answers = (j: string, e: string) =>
      stepsOf(j, e)
        .flatMap((s) => s.examples ?? [])
        .filter((x) => new RegExp(x.page).test('/dossier/identite'))
        .map((x) => x.fields?.['inv-id-other'])
    expect([answers('J2', 'adviser'), answers('J3', 'client')]).toEqual([['no'], ['no']])
  })

  // X6's sales were sent to a fund's page, which is the middle office's (#897): no link on the
  // funds' list, no bubble (8 December).
  it('opens a fund’s page in the back office only for a role that may manage funds', () => {
    const wrong = offered.flatMap((j) =>
      j.entries.flatMap((e) =>
        stepsOf(j.id, e.id).flatMap((s, i) => {
          if (s.app !== 'backoffice') return []
          const role = DEMO_PROFILES.find((p) => p.persona.key === s.profile)?.role as StaffRole
          // Its page or its NAVs, by the step's page or by any path its `reach` accepts.
          const reach = new RegExp(s.reach)
          const opens =
            /^\/fonds\/[^/?]+/.test(s.at) ||
            ['/fonds/f1', '/fonds/f1/valeurs-liquidatives'].some((p) => reach.test(p))
          return opens && !STAFF_RIGHTS[role]?.includes('fund.manage')
            ? [`${j.id} ${e.id} step ${i + 1}`]
            : []
        }),
      ),
    )
    expect(wrong).toEqual([])
  })

  // X7 was under « Conformité » and started as Benoît Lormel, an adviser (8 December): a journey
  // is listed under the profession of its first entry's player, and an entry first under its own.
  it('lists each journey and each entry under the profession of who plays its first step', () => {
    const PROFESSION: Record<string, string> = {
      'run-client': 'retail',
      investor_advised: 'retail',
      investor_direct: 'retail',
      lp_team_admin: 'institutional',
      adviser: 'adviser',
      firm_admin: 'head',
      middle_office: 'middle',
      sales: 'sales',
      compliance: 'compliance',
    }
    const wrong = offered.flatMap((j) =>
      j.entries.flatMap((e, n) => {
        const first = stepsOf(j.id, e.id)[e.step - 1]
        const role =
          first?.profile === RUN_CLIENT
            ? 'run-client'
            : DEMO_PROFILES.find((p) => p.persona.key === first?.profile)?.role
        const plays = PROFESSION[role ?? ''] ?? `? ${role}`
        return [
          ...(e.professions[0] === plays
            ? []
            : [`${j.id} ${e.id}: ${e.professions[0]}, plays ${plays}`]),
          ...(n === 0 && j.professions[0] !== plays
            ? [`${j.id}: ${j.professions[0]}, plays ${plays}`]
            : []),
        ]
      }),
    )
    expect(wrong).toEqual([])
  })

  it('starts each entry of a journey to play at its step, from the same list', () => {
    for (const j of offered.filter((o) => o.kind === 'play')) {
      const lists = j.entries.map((e) => stepsOf(j.id, e.id))
      // One list for every entry, but a step an entry plays its own way, with its own texts
      // (J5 from the adviser: the client confirms what he prepared, the owner, 8 December 2026).
      for (const list of lists)
        for (const [n, step] of list.entries())
          expect(step === lists[0]?.[n] || step.text !== undefined, `${j.id} ${n + 1}`).toBe(true)
    }
  })

  it('has each step’s instruction and label in the texts', () => {
    const has = new Set<string>(keys)
    const missing = offered.flatMap((j) =>
      j.entries
        .flatMap((e) =>
          stepsOf(j.id, e.id).map((s, i) => `demo.journey.${j.id}.${s.text ?? `step.${i + 1}`}`),
        )
        .flatMap((k) => [k, `${k}.label`])
        .filter((k) => !has.has(k)),
    )
    expect(missing).toEqual([])
  })
})

// BO-21's control (J1, J3): the order of `guide-way.dom.test.ts` in the back office's
// `souscriptions/[id]`. Without it, the order's tabs were pointed in turn (the eleventh replay).
describe('the middle office’s control of a signed order', () => {
  it('is pointed in J1 and in J3, then J3 goes on to « Opérations »', () => {
    const CHECK = [
      'form:has(input[name="action"][value="check"]) button[type="submit"]:not(:disabled)',
      'button[form="bo21-vu"]:not([data-seen])',
      '.iv-checkrow .bo-ack:not(.bo-ack--done) a.iv-button',
      '.iv-apptab[href*="onglet=controle"]:not([aria-current])',
    ]
    expect(stepsOf('J1', 'adviser')[4]?.points?.split(' || ')).toEqual(CHECK)
    // BO-80's payment, as the back office's `operations/guide-way.dom.test.ts` walks it (o1).
    const PAY = [
      'body:has(a[data-paid][href$="ordre=:order"]) .iv-apptab[href="/operations/centralisation"]',
      'a[href$="ordre=:order&simuler=virement"]',
      'a[data-awaits][href$="ordre=:order"]',
    ]
    const way = readFileSync(
      join(APPS, 'backoffice/src/app/(espace)/operations/guide-way.dom.test.ts'),
      'utf8',
    )
    expect(PAY.every((one) => way.includes(`'${one.replaceAll(':order', 'o1')}'`))).toBe(true)
    expect(stepsOf('J3', 'client')[5]?.points?.split(' || ')).toEqual([
      ...CHECK,
      'body:has(#bo21-checks):not(:has(input[name="action"][value="check"])) a[href="/operations"]',
      ...PAY,
      'form.iv-run__go button[type="submit"]',
    ])
    // BO-81's run, once its class is chosen: J1's centralisation too, after the payment.
    expect(stepsOf('J1', 'adviser')[6]?.points?.split(' || ')).toEqual([
      ...PAY,
      'form.iv-run__go button[type="submit"]',
    ])
  })

  // BO-43's form ends with « Confirmer »: J1's namesake is cleared, by « Écarter » (the twelfth
  // replay). BO-43’s `page.test.ts` « offers « Écarter » by its action » holds the markup.
  it('clears J1’s namesake by « Écarter »', () => {
    expect(stepsOf('J1', 'adviser')[5]?.points).toBe('button[name="action"][value="clear"]')
  })
})

describe('J3’s test, filled with the example', () => {
  // « Souscrire » opens the order at INV-50, which sends her on to the fund: away from the step,
  // the guide pointed « Fermer » meanwhile (the eleventh replay).
  it('reaches every page of her order up to the test', () => {
    const reach = new RegExp(stepsOf('J3', 'client')[2]?.reach ?? '$^')
    expect(
      ['informations', 'fonds', 'test', 'montant'].map((p) => reach.test(`/souscrire/o1/${p}`)),
    ).toEqual([true, true, true, false])
  })
  it('never refuses her: appropriate on an evergreen fund, a warning on a closed-ended one', () => {
    const data = stepsOf('J3', 'client')
      .flatMap((s) => s.examples ?? [])
      .flatMap((e) => e.blocks ?? [])
      .find((b) => b.kind === 'suitability_test')?.data as Answers
    const result = (profile: 'evergreen' | 'closed_ended', regime: Regime) =>
      assess({ answers: data, profile, regime, attempt: 1, fundDistributes: false }).result
    expect([
      result('evergreen', 'appropriateness'),
      result('closed_ended', 'appropriateness'),
      result('evergreen', 'eltif_suitability'),
      result('closed_ended', 'eltif_suitability'),
    ]).toEqual(['appropriate', 'warning', 'appropriate', 'warning'])
  })
})

describe('a journey’s steps from an entry it does not have', () => {
  it('are none, an inherited name included', () => {
    for (const [journey, entry] of [
      ['X1', 'adviser'],
      ['J7', 'client'],
      ['X1', 'constructor'],
      ['__proto__', 'constructor'],
      ['constructor', 'name'],
    ])
      expect(stepsOf(journey ?? '', entry ?? ''), `${journey} ${entry}`).toEqual([])
  })
})

describe('J7’s tax example (INV-65)', () => {
  it('names the fields the page draws: a radio per question, `et-<question>`, and `et-signer`', () => {
    const page = readFileSync(
      join(APPS, 'investor/src/app/(tunnel)/engagement/[id]/dossier/fiscalite/tax-step.tsx'),
      'utf8',
    )
    const fields = Object.keys(stepsOf('J7', 'lp')[2]?.examples?.[0]?.fields ?? {})
    expect(fields).toEqual([...QUESTIONS.map((q) => `et-${q}`), 'et-signer'])
    expect(QUESTIONS.every((q) => q in J7_TAX_EXAMPLE)).toBe(true)
    expect([page.includes('name={`et-${key}`}'), page.includes('name="et-signer"')]).toEqual([
      true,
      true,
    ])
  })
})

// The replay after #1282: step 5's reach missed BO-42, so the bubble sent compliance back to BO-41
// and BO-41 sent it to BO-42; and once the node shown was decided, BO-42 had no gesture left.
describe('J7 on BO-42 (steps 2 and 5)', () => {
  const NODE = 'button.iv-node[data-undecided]'
  const ACCEPT = 'form:has(input[name="action"][value="accept_link"]) button[type="submit"]'
  const first = (points: string | undefined, shown: string[]) =>
    (points ?? '').split(' || ').find((a) => shown.includes(a))

  it('reaches BO-40, BO-41 and BO-42 at step 5, and no other page of compliance', () => {
    const reach = new RegExp(stepsOf('J7', 'lp')[4]?.reach ?? '$^')
    expect(
      [
        '/conformite',
        '/conformite/dossiers/:file',
        '/conformite/entites/:file',
        '/conformite/conformite/entites/:file',
        '/conformite/dossiers/other',
      ].map((p) => reach.test(p)),
    ).toEqual([true, true, true, false, false])
  })

  it('points to a node still to decide once the node shown has no « Accepter » left', () => {
    for (const n of [1, 4]) {
      const points = stepsOf('J7', 'lp')[n]?.points
      expect([[ACCEPT, NODE], [NODE]].map((shown) => first(points, shown))).toEqual([ACCEPT, NODE])
    }
    // Step 5: the graph before blocks 2 and 4, as the page orders them.
    const CONFIRM =
      'form:has(input[name="action"][value="confirm_beneficial_owner"]) button[type="submit"]'
    const POWER = 'form:has(input[name="action"][value="accept_power"]) button[type="submit"]'
    expect(first(stepsOf('J7', 'lp')[4]?.points, [POWER, CONFIRM, NODE])).toBe(NODE)
    // The kit marks the holder of a link to decide, whatever the node's state draws.
    const kit = readFileSync(join(APPS, '../packages/ui/src/business/institutional.tsx'), 'utf8')
    expect(kit.includes('data-undecided={undecided.has(node.id) || undefined}')).toBe(true)
  })

  it('leads the second signatory from her home to her signature (step 7)', () => {
    const step = stepsOf('J7', 'lp')[6]
    const reach = new RegExp(step?.reach ?? '$^')
    expect(
      ['/', '/souscriptions', '/engagement/:order/signatures'].map((p) => reach.test(p)),
    ).toEqual([true, true, true])
    const points = (step?.points ?? '').split(' || ')
    // The signature first, then the order's row, then the list from the home.
    const row = points.indexOf('a.iv-rowlink[href$="/:order/signatures"]')
    const list = points.indexOf('main a[href="/souscriptions"]')
    expect([row > points.indexOf('.iv-sign__go .iv-button'), list > row]).toEqual([true, true])
  })

  it("closes the register gap in its panel, never by BO-42's own tab", () => {
    const points = (stepsOf('J7', 'lp')[4]?.points ?? '').split(' || ')
    // BO-42's tab carries the page's own address: on `?clore=` it would close the panel.
    const toBo42 = points.filter((a) => a.includes('a[href$="/conformite/entites/'))
    expect(toBo42.length > 0 && toBo42.every((a) => a.includes(':not(.iv-apptab)'))).toBe(true)
    // BO-41's way there only while BO-41 says BO-42's work is open: done, its decision.
    expect(toBo42.every((a) => a.startsWith('body:has([data-registers="open"]) '))).toBe(true)
    // The panel's foot button submits the form by script: it has no `form` attribute to read.
    const panel = points.findIndex((a) => a.includes('.iv-sidepanel:has(#bo42-close)'))
    const link = points.indexOf('a[href*="?clore="]')
    expect(panel >= 0 && panel < link).toBe(true)
    expect(points.some((a) => a.includes('button[form="bo42-close"]'))).toBe(false)
    const page = readFileSync(
      join(APPS, 'backoffice/src/app/(espace)/conformite/entites/[id]/page.tsx'),
      'utf8',
    )
    expect(page.includes('<form id="bo42-close"')).toBe(true)
    const bo41 = readFileSync(
      join(APPS, 'backoffice/src/app/(espace)/conformite/dossiers/[id]/page.tsx'),
      'utf8',
    )
    expect(
      bo41.includes(
        "data-registers={points + category + ownership + powers > 0 ? 'open' : undefined}",
      ),
    ).toBe(true)
  })
})
