import { callCore, caller } from '@1vest/portal/server'

/**
 * INV-22 « Vue par transparence » (#437, step 2): what the holder holds through their funds, as
 * `core` reads it from each fund's latest report, with the estimates `core` computes. The page
 * writes them; it computes nothing but the filters.
 */
export type LookThroughLine = {
  name: string
  isCodeName: boolean
  sector: string | null
  country: string | null
  exposureCents: number | null
  funds: {
    fund: { id: string; name: string }
    weightBp: number | null
    weightBasis: string | null
    exposureCents: number | null
    asOf: string
    page: number | null
    pageLast: number | null
    documentId: string | null
  }[]
}

export type LookThrough = {
  lines: LookThroughLine[]
  coverage: {
    fund: { id: string; name: string }
    lines: number
    codeNames: boolean
    asOf: string | null
    document: { id: string; title: string } | null
    /** A fund whose report names no line: its sectors' date, or its latest report's. */
    sectorsAsOf: string | null
    reportAsOf: string | null
  }[]
  documents: { id: string; title: string }[]
  weightsAsOf: { from: string; to: string } | null
  valuesAsOf: { from: string; to: string } | null
}

/** The holder's look-through, or null when `core` refuses it. A failure of `core` is thrown. */
export async function lookThrough(holder: string): Promise<LookThrough | null> {
  const response = await callCore(`investor/holders/${holder}/look-through`, await caller())
  if (response.status >= 500) throw new Error(`core answered ${response.status} to a read`)
  return response.status === 200 ? ((await response.json()) as LookThrough) : null
}
