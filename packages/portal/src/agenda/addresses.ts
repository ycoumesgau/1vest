/**
 * The addresses of « Ajouter à mon agenda » (calendar feed ADR), built from the portal's
 * configured address (`INVESTOR_URL`, `PARTNER_URL`), never from a request's host.
 */
export type FeedAudience = 'investor' | 'partner'

/** Where a portal serves the feed and the QR code's link, without a session. */
export const FEED_PATH = '/flux-agenda'

const trim = (base: string) => base.replace(/\/+$/, '')

/** The address a calendar reads: « Copier le lien ». */
export const httpsOf = (base: string, token: string) => `${trim(base)}${FEED_PATH}/${token}.ics`

/** Apple's Calendar, and a calendar of a phone, subscribe through `webcal://`. */
export const webcalOf = (base: string, token: string) =>
  httpsOf(base, token).replace(/^https?:/, 'webcal:')

/** Google Agenda's page that offers to add a calendar by its address. */
export const googleOf = (base: string, token: string) =>
  `https://calendar.google.com/calendar/render?cid=${encodeURIComponent(webcalOf(base, token))}`

/** Outlook on the web's page that adds a calendar from the web, with its name. */
export const outlookOf = (base: string, token: string, name: string) =>
  `https://outlook.live.com/calendar/0/addfromweb?url=${encodeURIComponent(
    httpsOf(base, token),
  )}&name=${encodeURIComponent(name)}`

/** The QR code's address, which a phone opens once. */
export const codeOf = (base: string, linkToken: string) =>
  `${trim(base)}${FEED_PATH}/code/${linkToken}`

/**
 * The device the window recommends for (D2 `PAR-27-etats` 7: « Outlook sur un PC, le Calendrier
 * d'Apple sur un Mac »; D1 `MCalendrierAgenda`: « Recommandé sur cet iPhone »). An iPad that
 * says it is a Mac is taken as one: both subscribe through Apple's Calendar.
 */
export type Device = 'mac' | 'iphone' | 'ipad' | 'pc' | 'android' | 'other'

export function deviceOf(userAgent: string | null | undefined): Device {
  const ua = userAgent ?? ''
  if (/iPhone|iPod/.test(ua)) return 'iphone'
  if (/iPad/.test(ua)) return 'ipad'
  if (/Android/.test(ua)) return 'android'
  if (/Macintosh|Mac OS X/.test(ua)) return 'mac'
  if (/Windows/.test(ua)) return 'pc'
  return 'other'
}

/** Apple's Calendar is the device's own on a Mac, an iPhone, an iPad; Outlook elsewhere. */
export const appleDevice = (device: Device) =>
  device === 'mac' || device === 'iphone' || device === 'ipad'

/** A phone: no QR code to scan with itself, and Google Agenda is only offered as a link to copy. */
export const phoneDevice = (device: Device) => device === 'iphone' || device === 'android'
