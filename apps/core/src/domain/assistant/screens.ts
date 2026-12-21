import { z } from 'zod'
import type { Audience } from '../auth/signIn'
import { firmOfHousehold } from '../households/file'
import { getPack } from '../meeting-packs/service'
import { getSubscription } from '../reads/index'
import { pickHolders } from './holders'
import { findFund, holderRefusal, type ToolContext } from './tools'

/**
 * `open_screen` (#448): Claire offers a screen of the portal under her answer, « Ouvrir … »; the
 * person opens it with a click, never Claire. The screens are a closed list by audience, and a
 * target is checked by the read its screen makes, under the session's rights: what the session
 * could not open is not offered. The portal maps each screen to its route and draws the button
 * (D0 v103, `iv-bubble__actions`).
 *
 * `suggest_follow_ups`: up to three questions the person may ask next, shown under the answer
 * (D2 v156, PAR-70 « Pour continuer »); none, nothing shown.
 */

// Only the screens a portal has built (#496): the investor's look-through (INV-22) and the back
// office's fund page join their audience with the pull request that ships the page, so Claire
// never offers a button the portal cannot draw. The adviser's meeting pack (PAR-71) is built.
export const SCREENS = {
  investor: ['portfolio', 'operations', 'documents', 'subscription', 'fund'],
  partner: ['client', 'household', 'subscriptions', 'fund', 'meeting_pack'],
  backoffice: ['worklist', 'subscriptions', 'subscription', 'investor'],
} as const satisfies Record<Audience, readonly string[]>

/** The back office's subscriptions list, as its filters read (BO-20). */
export const SUBSCRIPTION_FILTERS = [
  'in_progress',
  'to_check',
  'awaiting_onevest',
  'mine',
  'all',
] as const

export type Screen = (typeof SCREENS)[Audience][number]

/** The screens that open one thing, and how the model names it. */
const NAMED: Partial<Record<Screen, string>> = {
  subscription: 'the subscription’s id, as get_subscription_status or list_my_actions gives it',
  fund: 'the fund, by its code, short name or name',
  client: 'the client, by name or id',
  household: 'the household’s id, or one of its clients by name or id',
  investor: 'the investor (holder), by name or id',
  meeting_pack: 'the meeting pack’s id, as prepare_meeting_pack gave it',
}

export type ScreenTarget = {
  screen: Screen
  id: string | null
  filter: (typeof SUBSCRIPTION_FILTERS)[number] | null
}

export type ScreenRefusal = { error: string; note: string; choices?: string[] }

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

const notFound = (note: string): ScreenRefusal => ({ error: 'not_found', note })

export const screenInput = (audience: Audience) =>
  z.object({
    screen: z
      .enum(SCREENS[audience] as unknown as [string, ...string[]])
      .describe('The screen to offer.'),
    id: z
      .string()
      .min(1)
      .max(120)
      .optional()
      .describe(
        `What the screen opens, required for ${Object.entries(NAMED)
          .filter(([s]) => (SCREENS[audience] as readonly string[]).includes(s))
          .map(([s, what]) => `${s} (${what})`)
          .join(', ')}.`,
      ),
    filter: z
      .enum(SUBSCRIPTION_FILTERS)
      .optional()
      .describe(
        'For the back office’s subscriptions list only: in progress (the default), to check (« À contrôler »), awaiting 1vest, mine, all.',
      ),
  })

/** The screen asked, checked under the session's rights: its target, or why it cannot open. */
export async function checkScreen(
  ctx: ToolContext,
  input: { screen: string; id?: string; filter?: string },
): Promise<ScreenTarget | ScreenRefusal> {
  const { audience } = ctx.rights
  const screen = input.screen as Screen
  if (!(SCREENS[audience] as readonly string[]).includes(screen)) {
    return notFound('Not a screen of this portal.')
  }
  const filter =
    audience === 'backoffice' && screen === 'subscriptions'
      ? ((input.filter as ScreenTarget['filter']) ?? 'in_progress')
      : null
  const ref = input.id?.trim()
  if (!(screen in NAMED)) return { screen, id: null, filter }
  if (!ref) return { error: 'missing_id', note: `Say which: ${NAMED[screen]}.` }
  switch (screen) {
    case 'subscription': {
      if (!UUID.test(ref)) return notFound('No subscription of that id this user may open.')
      const read = await getSubscription(ctx.db, ctx.rights, ref.toLowerCase())
      return read.ok
        ? { screen, id: ref.toLowerCase(), filter }
        : notFound('No subscription of that id this user may open.')
    }
    case 'fund': {
      const fund = await findFund(ctx, ref)
      return fund
        ? { screen, id: fund.id, filter }
        : notFound('No fund of that name that this user may read.')
    }
    case 'meeting_pack': {
      if (!UUID.test(ref)) return notFound('No meeting pack of that id this user may open.')
      const read = await getPack(ctx.db, ctx.rights, ref.toLowerCase())
      return read.ok
        ? { screen, id: ref.toLowerCase(), filter }
        : notFound('No meeting pack of that id this user may open.')
    }
    case 'household': {
      if (UUID.test(ref)) {
        const found = await firmOfHousehold(ctx.db, ctx.rights, ref)
        if (found.ok) return { screen, id: ref.toLowerCase(), filter }
      }
      const picked = await pickHolders(ctx.db, ctx.rights, ref)
      if (!picked.ok) return holderRefusal(picked)
      const household = picked.holders[0]?.household
      return household
        ? { screen, id: household.id, filter }
        : notFound('This client is in no household of the firm.')
    }
    default: {
      // A client, an investor: one holder the session reads.
      const picked = await pickHolders(ctx.db, ctx.rights, ref)
      if (!picked.ok) return holderRefusal(picked)
      const holder = picked.holders[0]
      return holder ? { screen, id: holder.id, filter } : notFound('No such holder.')
    }
  }
}

export const OPEN_SCREEN_DESCRIPTION =
  'Offer the user a screen of their portal: a button « Ouvrir … » appears under your answer, and the screen opens only when the user clicks it. Call it when the user would continue on that screen. The result is the checked target, or not_found when the user cannot open it: then offer nothing.'

export const followUpsInput = z.object({
  questions: z
    .array(z.string().min(3).max(120))
    .min(1)
    .max(3)
    .describe('One to three short questions, in the user’s language, as the user would ask them.'),
})

export const FOLLOW_UPS_DESCRIPTION =
  'Suggest up to three questions the user may ask next, shown under your answer as buttons. Each one your tools can answer, about what the user just read; never a question asking for advice. It is asked once your answer is written: write nothing with it.'
