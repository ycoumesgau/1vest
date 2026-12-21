import type { Locale } from '@1vest/i18n'
import type { HelpItem } from '../components/household-actions'
import { type FileStepKey, stepHref } from './client-file'
import type { ClientLine } from './core'
import { day, fileStatusLabel, say } from './format'
import { FILE_TONE } from './household'

/**
 * PAR-21's « Aider à mettre à jour » by the file's status (#897, D2 v197 PAR-avant-clic 2 c):
 * offered where the adviser's entries are taken (a draft, a file to complete, an update due,
 * restricted); never on a file 1vest refused, which no longer changes (D2 v202, #1057); « Voir l'envoi » once sent to the client to confirm; none while 1vest holds
 * it, a line saying since when instead (2 a); none on an approved file with nothing due.
 */
export type FileHelp =
  | { kind: 'help'; href: string }
  | { kind: 'view'; href: string }
  | { kind: 'review'; since: string | null }
  | null

const IN_ONEVEST = ['submitted', 'in_review']
const OPEN = ['draft', 'info_requested', 'update_due', 'restricted']

export function fileHelp(
  holderId: string,
  status: string | null | undefined,
  file: { sentToHolderAt?: string | null; submittedAt?: string | null } | null,
  first: FileStepKey = 'identity',
): FileHelp {
  if (!status) return null
  if (IN_ONEVEST.includes(status)) return { kind: 'review', since: file?.submittedAt ?? null }
  if (!OPEN.includes(status)) return null
  if (file?.sentToHolderAt) return { kind: 'view', href: stepHref(holderId, 'send') }
  return { kind: 'help', href: stepHref(holderId, first) }
}

/**
 * A subscriber's entry in a household's « Aider à mettre à jour » menu (D2 v197 PAR-avant-clic
 * 2 b, replacing v151 state 12): a file in 1vest's hands, or approved with nothing due, stays
 * in the list greyed, with why; the others open PAR-24 as before.
 */
export function householdHelpItem(
  s: { holderId: string; name: string },
  f: NonNullable<ClientLine['file']>,
  state: 'overdue' | 'due' | 'none',
  l: Locale,
): HelpItem {
  const inOnevest = IN_ONEVEST.includes(f.status)
  const quiet = f.status === 'approved' && state === 'none'
  const meta = inOnevest
    ? f.submittedAt
      ? say('partner.household.help.in_review', l, { date: day(f.submittedAt, l) })
      : say('partner.household.help.in_review.undated', l)
    : quiet
      ? f.nextReviewAt
        ? say('partner.household.help.nothing', l, { date: day(f.nextReviewAt, l) })
        : say('partner.household.help.nothing.undated', l)
      : f.dueOn
        ? say(
            state === 'none' ? 'partner.household.help.review' : 'partner.household.help.due',
            l,
            {
              date: day(f.dueOn, l),
            },
          )
        : ''
  return {
    href: stepHref(s.holderId, 'identity'),
    icon: 'person',
    title: say('partner.household.help.own', l, { name: s.name }),
    meta,
    badge:
      state === 'overdue'
        ? { tone: 'error', label: say('partner.household.help.overdue', l) }
        : { tone: FILE_TONE[f.status] ?? 'info', label: fileStatusLabel(f.status, l) },
    ...(inOnevest || quiet ? { disabled: true } : {}),
  }
}
