/**
 * Expo's push service (foundations 13, « the push service of the mobile framework »): the server
 * sends to `exp.host`, which hands the message to Apple. The access token (`EXPO_ACCESS_TOKEN`,
 * on Vercel `core`) is never printed. Two calls: send, which answers a ticket per message, and
 * receipts, which say later what Apple did with each ticket.
 */
export const EXPO_SEND_URL = 'https://exp.host/--/api/v2/push/send'
export const EXPO_RECEIPTS_URL = 'https://exp.host/--/api/v2/push/getReceipts'
/** Each call to Expo answers within this time, or is given up (`TimeoutError`). */
export const EXPO_TIMEOUT_MS = 10_000

export type PushMessage = {
  to: string
  title: string
  body: string
  badge: number
  sound: 'default'
  /** The portal's path the shell opens after the lock: relative, never a full address. */
  data: { path: string }
}

/** Expo's answer for one message or one receipt: its error code in `details.error`. */
export type PushTicket =
  | { status: 'ok'; id?: string }
  | { status: 'error'; message?: string; details?: { error?: string } }

export type PushService = {
  send: (message: PushMessage) => Promise<PushTicket>
  receipts: (ids: string[]) => Promise<Record<string, PushTicket>>
}

export class PushServiceError extends Error {
  constructor(readonly code: string) {
    super(code)
    this.name = 'PushServiceError'
  }
}

type Fetch = typeof fetch

export function expoService(token: string, fetcher: Fetch = fetch): PushService {
  const post = async (url: string, body: unknown) => {
    const response = await fetcher(url, {
      method: 'POST',
      headers: {
        accept: 'application/json',
        'content-type': 'application/json',
        authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(body),
      // A hanging Expo must not hold the run: a timeout is thrown, and the row tried again.
      signal: AbortSignal.timeout(EXPO_TIMEOUT_MS),
    })
    // The answer's text may quote the request: only its status is kept.
    if (!response.ok) throw new PushServiceError(`expo_http_${response.status}`)
    return (await response.json()) as { data?: unknown }
  }
  return {
    send: async (message) => {
      const answer = await post(EXPO_SEND_URL, [message])
      const ticket = Array.isArray(answer.data) ? (answer.data[0] as PushTicket | undefined) : null
      if (!ticket) throw new PushServiceError('expo_no_ticket')
      return ticket
    },
    receipts: async (ids) => {
      const answer = await post(EXPO_RECEIPTS_URL, { ids })
      const data = answer.data
      return data && typeof data === 'object' && !Array.isArray(data)
        ? (data as Record<string, PushTicket>)
        : {}
    },
  }
}

/** The service configured from the environment; null without a token (pushes are held). */
export function pushServiceFrom(env: Record<string, string | undefined> = process.env) {
  const token = env.EXPO_ACCESS_TOKEN?.trim()
  return token ? expoService(token) : null
}
