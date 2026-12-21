import { cache } from 'react'
import { bo } from '../../../lib/core'
import type { Words } from '../../../lib/say'
import { familiesHeld } from './parametres/families'

/**
 * The tabs of « Administration » (D3 v92-v116: BO-90 to BO-94) that this back office serves, in
 * the canvas's order: « Vue d'ensemble » and « Utilisateurs et rôles » for the administrator,
 * « Paramètres » once `core` holds a family drawn and built here, opening on the first
 * (`familiesHeld`: « Conformité », #574, then « File de travail », #253), « Journal d'audit » (BO-91) and « Journal des e-mails » (BO-92)
 * for those who may read them, « Intégrations » (BO-93) for the administrator, and
 * « Démonstration ».
 */
export const adminParameters = cache(async () => (await bo.parameters()) ?? [])

/** The section's counts, read once per request: the menu's (`core`). */
const adminKinds = cache(async () => (await bo.counts())?.sections.admin?.kinds ?? {})

/** The e-mails that failed to leave: the count of « Journal des e-mails ». */
const failedCount = async () => (await adminKinds())['outbox.failed'] ?? 0

/** BO-93's links in failure: the count of « Intégrations ». */
const failingLinks = async () => (await adminKinds())['integration.failed'] ?? 0

/** BO-90 « Vue d'ensemble » and « Utilisateurs et rôles » are the administrator's (`staff.manage`). */
export const isAdmin = (w: Words) => w.me?.staffRoles.includes('admin') ?? false

/** BO-91 is the administrator's and compliance's (`audit.read`). */
export const readsAudit = (w: Words) =>
  w.me?.staffRoles.some((role) => role === 'admin' || role === 'compliance') ?? false

/** BO-92 is the administrator's and the middle office's (`outbox.read`). */
export const readsMails = (w: Words) =>
  w.me?.staffRoles.some((role) => role === 'admin' || role === 'middle_office') ?? false

export async function adminTabs(
  w: Words,
  current: 'overview' | 'users' | 'params' | 'integrations' | 'audit' | 'mails' | 'demo',
) {
  const admin = isAdmin(w)
  const family = admin ? familiesHeld(await adminParameters())[0] : undefined
  const failed = readsMails(w) ? await failedCount() : 0
  const failing = admin ? await failingLinks() : 0
  return [
    ...(admin
      ? [
          {
            href: '/administration',
            label: w.say('bo.admin.tab.overview'),
            current: current === 'overview',
          },
          {
            href: '/administration/utilisateurs-et-roles',
            label: w.say('bo.admin.tab.users'),
            current: current === 'users',
          },
        ]
      : []),
    ...(family
      ? [
          {
            href: family.href,
            label: w.say('bo.admin.tab.params'),
            current: current === 'params',
          },
        ]
      : []),
    // BO-93 « Intégrations », the administrator's (D3 v224), after « Paramètres ».
    ...(admin
      ? [
          {
            href: '/administration/integrations',
            label: w.say('bo.admin.tab.integrations'),
            current: current === 'integrations',
            ...(failing > 0
              ? {
                  count: failing,
                  todo: true,
                  said: w.say(failing === 1 ? 'bo.int.failed.said.one' : 'bo.int.failed.said', {
                    n: failing,
                  }),
                }
              : {}),
          },
        ]
      : []),
    ...(readsAudit(w)
      ? [
          {
            href: '/administration/journal-d-audit',
            label: w.say('bo.admin.tab.audit'),
            current: current === 'audit',
          },
        ]
      : []),
    ...(readsMails(w)
      ? [
          {
            href: '/administration/journal-des-e-mails',
            label: w.say('bo.admin.tab.mails'),
            current: current === 'mails',
            ...(failed > 0
              ? {
                  count: failed,
                  todo: true,
                  said: w.say(failed === 1 ? 'bo.mails.failed.said.one' : 'bo.mails.failed.said', {
                    n: failed,
                  }),
                }
              : {}),
          },
        ]
      : []),
    {
      href: '/administration/demonstration',
      label: w.say('bo.admin.tab.demo'),
      current: current === 'demo',
    },
  ]
}
