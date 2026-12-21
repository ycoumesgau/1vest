import type { InvestorFile, ScreeningLine } from '../../../../../lib/core'
import { registerReports } from '../../../../../lib/report-task'
import type { Words } from '../../../../../lib/say'

/**
 * BO-41's decision closed by the screening (D3 v187 `BO-44-direct-etats` state 4): while a
 * screening is owed or a possible match waits, the decision is closed with a banner that says
 * what to do first and leads to it; the error banner is the server's refusal when the page was
 * open before the screening. Both lead to BO-44 « Relancer un criblage » for a screening owed, to
 * BO-43 for a match.
 */
export type Step = { href: string; label: string }
export type GateBanner = { kind: 'error' | 'lock'; title: string; text: string; step: Step }

/** `core`'s refusal of an approval for the screening or the registers, from the page's `erreur`. */
export function refusedFor(error: string | undefined) {
  return error === 'invalid.screening.hits_pending'
    ? ('hits_pending' as const)
    : error === 'invalid.screening.not_screened'
      ? ('not_screened' as const)
      : error === 'invalid.register.gaps_open'
        ? ('gaps_open' as const)
        : null
}

export function decisionGate(
  file: Pick<InvestorFile, 'id' | 'holderId' | 'screeningOwed' | 'registers' | 'registryReports'>,
  pending: ScreeningLine[],
  /** The holder's name, for a match on the holder itself. */
  holderName: string,
  error: string | undefined,
  w: Pick<Words, 'say' | 'date'>,
) {
  const { say } = w
  const owed = file.screeningOwed ?? null
  const refused = refusedFor(error)
  const relaunch: Step = {
    href: `/conformite/criblage?relancer=1&titulaire=${file.holderId}`,
    label: say('bo.file.screening.relaunch'),
  }
  const match = pending[0]
  const review: Step | null = match?.hitId
    ? {
        href: `/conformite/correspondances/${match.hitId}?dossier=${file.id}`,
        label: say('bo.decide.hit.link'),
      }
    : null
  // BO-42 « 3. Registres » (D3 v187): its open points come after the screening, before the decision.
  // An open report of the register holds the approval as a gap does, never called a gap (D3 v220
  // `BO-42-registres-points-etats`, #1085).
  const gaps = file.registers?.open ?? 0
  // A report on a link is block 1's, counted with its proposals (D3 v232 2), not here.
  const reports = registerReports(file.registryReports).filter((r) => r.state === 'open')
  const open = gaps + reports.length
  const registers: Step = {
    href: `/conformite/entites/${file.id}`,
    label: say('bo.decide.registers.link'),
  }
  const screeningFirst = owed || match || refused === 'not_screened' || refused === 'hits_pending'
  const step: Step =
    owed || (refused === 'not_screened' && !review)
      ? relaunch
      : !screeningFirst && (refused === 'gaps_open' || open > 0)
        ? registers
        : (review ?? { href: '/conformite/criblage', label: say('bo.file.screening.see') })
  // « une correspondance possible sur Bastien Montclar »: the person screened on that line.
  const name = match?.subjectName || holderName
  const many = (owed?.people?.length ?? 0) > 1 ? 'many' : 'one'
  const banner: GateBanner | null = refused
    ? {
        kind: 'error',
        title: say('bo.decide.refused.title'),
        text:
          refused === 'hits_pending'
            ? say('bo.decide.refused.hits', { name })
            : refused === 'gaps_open'
              ? refusedRegisters(gaps, reports, w)
              : say(
                  owed?.reason === 'added' ? 'bo.decide.refused.added' : 'bo.decide.refused.owed',
                ),
        step,
      }
    : owed
      ? {
          kind: 'lock',
          title: say('bo.decide.owed.title'),
          text: say(
            owed.reason === 'added' ? `bo.decide.owed.text.added.${many}` : 'bo.decide.owed.text',
          ),
          step,
        }
      : match
        ? {
            kind: 'lock',
            title: say('bo.decide.hit.title'),
            text: say('bo.decide.hit.text', { date: w.date(match.ranAt ?? null), name }),
            step,
          }
        : open > 0
          ? { kind: 'lock', ...lockedByRegisters(gaps, reports, w), step }
          : null
  return { owed, refused, step, banner }
}

type OpenReport = NonNullable<InvestorFile['registryReports']>[number]
type Say = Pick<Words, 'say' | 'date'>

/** « 1 écart et 2 signalements »: what is left, by kind (D3 v220). */
export function leftByKind(gaps: number, reports: number, w: Pick<Words, 'say'>) {
  return w.say('bo.reg.left', {
    gaps: w.say(`bo.reg.left.gaps.${gaps > 1 ? 'many' : 'one'}`, { n: gaps }),
    reports: w.say(`bo.reg.left.reports.${reports > 1 ? 'many' : 'one'}`, { n: reports }),
  })
}

/** The closed decision's banner for the registers (D3 v187 for gaps alone, v220 with reports). */
function lockedByRegisters(gaps: number, reports: OpenReport[], w: Say) {
  const { say } = w
  const [report] = reports
  if (reports.length === 0)
    return {
      title: say('bo.decide.registers.title'),
      text: say(`bo.decide.registers.text.${gaps > 1 ? 'many' : 'one'}`, { n: gaps }),
    }
  if (gaps > 0)
    return {
      title: say('bo.decide.points.title'),
      text: say('bo.decide.points.text', { left: leftByKind(gaps, reports.length, w) }),
    }
  if (reports.length > 1)
    return {
      title: say('bo.decide.reports.title.many'),
      text: say('bo.decide.reports.text.many', { n: reports.length }),
    }
  return {
    title: say('bo.decide.reports.title.one'),
    text: say('bo.decide.reports.text.one', {
      lines: (report?.lines ?? [])
        .map((l) => say(`bo.reg.report.line.${l}`).toLowerCase())
        .join(', '),
      date: w.date(report?.at ?? null),
    }),
  }
}

/** `core`'s refusal for the registers, with the choice kept (D3 v187, v220). */
function refusedRegisters(gaps: number, reports: OpenReport[], w: Say) {
  const { say } = w
  if (reports.length === 0) return say('bo.decide.refused.registers')
  if (gaps > 0)
    return say('bo.decide.refused.points', { left: leftByKind(gaps, reports.length, w) })
  return reports.length > 1
    ? say('bo.decide.refused.reports.many', { n: reports.length })
    : say('bo.decide.refused.reports.one')
}
