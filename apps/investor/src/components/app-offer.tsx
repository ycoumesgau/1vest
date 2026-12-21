import { type AppLinks, anyLink, appLinks, portalUrls, storeFor } from '@1vest/portal/server'
import { headers } from 'next/headers'
import { AppCard } from '@/components/app-card'
import { api } from '@/lib/core'
import type { Texts } from '@/lib/text'

/**
 * The app card, left out for a user who already has a registered device: the app listed in
 * INV-103's « Appareils connectés » (PRD 1.13 rule 2, second half). The mounting point of the
 * mobile workstream (#375); the card itself is the investor portal's.
 */
export async function AppOffer({ x }: { x: Texts }) {
  if (!(await appOffered())) return null
  // BO-94's delay and link (#603), and the latest submission (rule 1): each unread keeps the card.
  const [settings, subs, links] = await Promise.all([
    api.appCard().catch(() => null),
    api.subscriptions().catch(() => null),
    appLinks().catch(() => null),
  ])
  const days = settings?.reshowDays ?? 30
  const offer = installOffer(links, (await headers()).get('user-agent'), portalUrls().investor)
  return (
    <AppCard
      locale={x.l}
      invite={settings?.installUrl ?? undefined}
      install={offer.button}
      scan={offer.qr}
      days={days}
      sentAt={latestSent(subs ?? [])}
      texts={{
        title: x.say('inv.home.app.title'),
        body: x.say('inv.home.app.body'),
        sub: x.say('inv.home.app.sub'),
        hidden:
          days === 1
            ? x.say('inv.home.app.hidden.for.one')
            : x.say('inv.home.app.hidden.for', { n: days }),
        open: x.say('inv.home.app.open'),
        close: x.say('inv.close'),
        qr: x.say('inv.home.app.qr'),
      }}
    />
  )
}

/**
 * Where the card leads to `/application`, in full (#1107). The phone's button, once this phone's
 * platform has its link: an iPhone can install while Android waits (the owner, 14 December 2026).
 * The QR code, once one link exists: the phone that scans it is unknown, and `/application` tells
 * a phone of the other platform that the app is not offered on it (D1 suite v41, state 4 a).
 * Without the portal's own address, neither.
 */
export function installOffer(
  links: AppLinks | null,
  userAgent: string | null,
  investor: string,
): { button?: string; qr?: string } {
  if (!links || !/^https?:\/\//.test(investor)) return {}
  const address = `${investor.replace(/\/+$/, '')}/application`
  return {
    button: storeFor(links, userAgent) ? address : undefined,
    qr: anyLink(links) ? address : undefined,
  }
}

/**
 * Whether the card is offered: not to a user with a registered device. The devices unread (`core`
 * down) offer it: a card is never worth a page's error (rule 1, « an offer, never a wall »).
 */
export async function appOffered(): Promise<boolean> {
  const devices = await api.sessions().catch(() => null)
  return !registered(devices?.sessions)
}

/** A device of the app among the user's sessions. */
export function registered(sessions: { kind: string }[] | undefined): boolean {
  return (sessions ?? []).some((s) => s.kind === 'app')
}

/** The latest signature among the user's orders: « the next submission » of PRD 1.13 rule 1. */
export function latestSent(subs: { signedAt: string | null }[]): string | null {
  return subs.reduce<string | null>(
    (latest, s) => (s.signedAt && (!latest || s.signedAt > latest) ? s.signedAt : latest),
    null,
  )
}

/**
 * The statuses of a sent order still being checked, paid or waiting for its units: « the file or
 * the order is sent, and while it is being checked » (PRD 1.13's table).
 */
export const SENT = [
  'under_review',
  'info_requested',
  'approved',
  'funded',
  // An institutional order, signed and being checked until 1vest confirms the commitment.
  'signed',
  'kyb_in_progress',
  'compliance_approved',
]

/** Something sent is in progress: the home's condition for the card (PRD 1.13, INV-10). */
export function sentInProgress(subs: { status: string }[], fileInReview = false): boolean {
  return fileInReview || subs.some((s) => SENT.includes(s.status))
}

/**
 * The home's « something sent »: an order, a first file sent and being checked (`fileHome`'s
 * `sent`), or an update of the file sent (`updateState`).
 */
export function homeOffers(
  subs: { status: string }[],
  home: { state: string } | null,
  updateState: string | null,
): boolean {
  return sentInProgress(subs, home?.state === 'sent' || updateState === 'sent')
}

/** The home's half-width sections after « Ce qui est attendu de vous », in their order. */
export function halfSections(on: { docs: boolean; adviser: boolean; update: boolean }) {
  return (['docs', 'adviser', 'update'] as const).filter((name) => on[name])
}

/** The card's section: beside a lone half section, else the whole row. */
export function cardClass(halves: unknown[]) {
  return halves.length % 2 === 0 ? 'inv-stack inv-wide' : 'inv-stack'
}

/**
 * The home's half-width section that takes the whole width (#602): without the card, the last of
 * an odd number, left alone on its row; with the card, none (the card pairs or fills the row).
 */
export function widened(halves: unknown[], cardShown: boolean) {
  return !cardShown && halves.length % 2 === 1 ? halves.at(-1) : null
}

/** INV-34: at the foot of the side column while the sent order is checked, paid or waits for its units. */
export function offersOnTracking(status: string, ended: boolean): boolean {
  return !ended && SENT.includes(status)
}

/** INV-48: under « Confirmer votre dossier » for a file sent without an order (PRD 1.13's table). */
export function offersOnRecap(flow: string): boolean {
  return flow === 'dossier'
}
