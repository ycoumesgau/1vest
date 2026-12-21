'use client'

import type { Locale } from '@1vest/i18n'
import { useInShell } from '@1vest/portal/native'
import { QrCode } from '@1vest/portal/native/qr'
import { Button, DemoQr, Dialog, MobileAppCard } from '@1vest/ui'
import { useEffect, useState } from 'react'

const KEY = 'iv-investor-appcard-hidden'
const DAY = 86_400_000

/**
 * A submission brings a closed card back (PRD 1.13 rule 1): called once a file or an update of it
 * is sent, which `core` dates nowhere the card can read. An order's signature is read from its
 * `signedAt` (`sentAt`).
 */
export function cardBack() {
  try {
    localStorage.removeItem(KEY)
  } catch {
    // Nothing was kept.
  }
}

/**
 * Whether a card closed at `at` (ms) is still away (PRD 1.13 rule 1): for `days`, or until the
 * next submission, `sentAt`, the latest order signed after it.
 */
export function stillHidden(at: number, now: number, days: number, sentAt?: string | null) {
  if (!at || now - at >= days * DAY) return false
  const sent = sentAt ? Date.parse(sentAt) : Number.NaN
  return !(sent > at)
}

/**
 * The card of the mobile app (PRD 1.13; D1 `Accueil`, v239 `MAccueilApplication` and
 * `AccueilApplicationMasquee`, #397; D0 v26 MobileAppCard): the QR code on a computer, on a phone
 * « Obtenir l'application » to the demonstration's invitation page (`invite`, BO-94, #603), or the
 * code without one; once the app's store links exist, its QR code and that button lead to
 * `/application` (#1107). Closed, it stays away for `days` (BO-94) or until the next submission, in this
 * browser; « Annuler » brings it back at once. It offers nothing inside the app; the server leaves
 * it out for a user with a registered device (`AppOffer`).
 */
export function AppCard({
  locale,
  invite,
  install,
  scan,
  days = 30,
  sentAt,
  texts,
}: {
  locale: Locale
  /** The demonstration's invitation page; without it, the phone's button shows the code. */
  invite?: string
  /**
   * The app's install address, `/application` in full (#1107), for the phone's button: offered
   * once this phone's platform has its store link.
   */
  install?: string
  /** The same address for the card's QR code, once one platform has its link. */
  scan?: string
  /** The days a closed card stays away (BO-94). */
  days?: number
  /** The latest submission: a card closed before it comes back. */
  sentAt?: string | null
  texts: {
    title: string
    body: string
    sub: string
    hidden: string
    open: string
    close: string
    qr: string
  }
}) {
  const [hidden, setHidden] = useState(false)
  const [open, setOpen] = useState(false)
  const app = useInShell()
  useEffect(() => {
    try {
      if (stillHidden(Number(localStorage.getItem(KEY)), Date.now(), days, sentAt)) setHidden(true)
    } catch {
      // Storage refused (private window): the card shows.
    }
  }, [days, sentAt])
  // Inside the app the card offers nothing (PRD 1.13, rule 2).
  if (app) return null
  return (
    <>
      <MobileAppCard
        id="h-app"
        title={texts.title}
        sub={texts.sub}
        hidden={hidden}
        hiddenText={texts.hidden}
        href={install ?? invite}
        qr={scan ? <QrCode value={scan} label={texts.qr} /> : undefined}
        onOpen={() => setOpen(true)}
        onHide={() => {
          setHidden(true)
          try {
            localStorage.setItem(KEY, String(Date.now()))
          } catch {
            // Hidden for this visit only.
          }
        }}
        onUndo={() => {
          setHidden(false)
          try {
            localStorage.removeItem(KEY)
          } catch {
            // Nothing was kept.
          }
        }}
        locale={locale}
      >
        {texts.body}
      </MobileAppCard>
      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        title={texts.open}
        actions={
          <Button variant="primary" onClick={() => setOpen(false)}>
            {texts.close}
          </Button>
        }
        locale={locale}
      >
        <DemoQr seed="h-app" large locale={locale} />
        <p>{texts.sub}</p>
      </Dialog>
    </>
  )
}
