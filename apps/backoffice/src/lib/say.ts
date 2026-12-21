import { locale as localeOf, viewer } from '@1vest/portal/server'
import { cache } from 'react'
import { formatsOf, type Say, type Words } from './formats'

export { type Say, sayer, type Words } from './formats'

/** A key built from data (a status, a kind): its words, or the fallback key's. */
export const sayOr = (say: Say, key: string, fallback: string, values?: Record<string, string>) =>
  say(key, values) || say(fallback, values)

/** The words of the request's caller: their language, their session. */
export const words = cache(async (): Promise<Words> => {
  const locale = await localeOf('backoffice')
  const me = await viewer('backoffice')
  return { ...formatsOf(locale), me }
})

/** Whole days between two instants, by the calendar of Paris. */
export function daysBetween(from: string, to: Date = new Date()): number {
  const day = (d: Date) =>
    Date.UTC(
      ...(new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Paris' })
        .format(d)
        .split('-')
        .map(Number) as [number, number, number]),
    )
  return Math.max(0, Math.round((day(to) - day(new Date(from))) / 86_400_000))
}

export { short } from './formats'
