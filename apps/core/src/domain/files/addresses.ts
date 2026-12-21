import { eq } from 'drizzle-orm'
import type { Rights } from '../access/authorize'
import type { Database } from '../db/client'
import * as t from '../db/schema'
import { invalid, notFound, type Outcome, ok } from '../outcome'

/**
 * The address lookup of INV-42 and PAR-24 (investor PRD 1.10; #210, point 3): one interface,
 * providers by country, called from `core` so that the portals never reach a provider. France
 * only for now: the national address base (Base Adresse Nationale), free, no key, in France.
 * BO-94 « Address providers » (PRD section 7) may set France to `manual`: no lookup, the
 * fields stay free. Another country's provider is to be tested (PRD section 7, item 7).
 */
export const ADDRESS_PROVIDERS_PARAMETER = 'file.address_providers'
export const ADDRESS_PROVIDERS = ['ban', 'manual'] as const
export type AddressProviders = { FR: (typeof ADDRESS_PROVIDERS)[number] }
export const ADDRESS_DEFAULTS: AddressProviders = { FR: 'ban' }

export const checkAddressProviders = (v: unknown): Record<string, string> | null => {
  const o = v as Record<string, unknown>
  const valid =
    typeof o === 'object' &&
    o !== null &&
    !Array.isArray(o) &&
    Object.keys(o).length === 1 &&
    (ADDRESS_PROVIDERS as readonly unknown[]).includes(o.FR)
  return valid ? null : { value: 'provider_by_country' }
}

const BAN = 'https://data.geopf.fr/geocodage/search'
const TIMEOUT_MS = 3000
const MIN_LENGTH = 3
const MAX_LENGTH = 200
const LIMIT = 5

export type FoundAddress = {
  label: string
  line: string
  postcode: string
  city: string
  cityCode: string
}

/**
 * Whether a provider was asked: `found` (its answer, maybe empty), `unavailable` (it failed, was
 * slow, or answered off its origin), `manual` (BO-94 asks no one). The fields stay free in all.
 */
export type AddressLookup = {
  status: 'found' | 'unavailable' | 'manual'
  addresses: FoundAddress[]
}

/**
 * `GET /v1/{investor|partner}/addresses?q=`: the addresses in France that start with what was
 * typed, five at most. A provider that fails or is slow gives none, and the fields stay free.
 * Staff enter no address in a journey (no D3 screen draws the lookup): not found for them.
 */
export async function searchAddresses(
  db: Database,
  rights: Rights,
  q: string | null,
  fetcher: typeof fetch = fetch,
): Promise<Outcome<AddressLookup>> {
  if (rights.audience === 'backoffice') return notFound()
  const text = (q ?? '').trim()
  if (text.length < MIN_LENGTH) return invalid({ q: 'too_short' })
  if (text.length > MAX_LENGTH) return invalid({ q: 'too_long' })
  if ((await addressProviders(db)).FR !== 'ban') return ok({ status: 'manual', addresses: [] })
  const unavailable = ok<AddressLookup>({ status: 'unavailable', addresses: [] })
  const url = `${BAN}?${new URLSearchParams({
    q: text,
    index: 'address',
    limit: String(LIMIT),
    autocomplete: '1',
  })}`
  try {
    const response = await fetcher(url, {
      signal: AbortSignal.timeout(TIMEOUT_MS),
      cache: 'no-store',
      // What she typed never follows a redirect off the national address base.
      redirect: 'error',
    })
    if (!response.ok) return unavailable
    const body = (await response.json()) as {
      features?: { properties?: Record<string, unknown> }[]
    }
    const addresses = (body.features ?? []).flatMap(({ properties: p = {} }) =>
      typeof p.label === 'string' &&
      typeof p.name === 'string' &&
      typeof p.postcode === 'string' &&
      typeof p.city === 'string' &&
      typeof p.citycode === 'string' &&
      (p.type === 'housenumber' || p.type === 'street' || p.type === 'locality')
        ? [
            {
              label: p.label,
              line: p.name,
              postcode: p.postcode,
              city: p.city,
              cityCode: p.citycode,
            },
          ]
        : [],
    )
    return ok({ status: 'found', addresses: addresses.slice(0, LIMIT) })
  } catch {
    return unavailable
  }
}

async function addressProviders(db: Database): Promise<AddressProviders> {
  const [row] = await db
    .select({ value: t.parameter.value })
    .from(t.parameter)
    .where(eq(t.parameter.key, ADDRESS_PROVIDERS_PARAMETER))
  return row && checkAddressProviders(row.value) === null
    ? (row.value as AddressProviders)
    : ADDRESS_DEFAULTS
}
