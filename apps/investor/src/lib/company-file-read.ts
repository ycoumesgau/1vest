import { callCore, caller } from '@1vest/portal/server'
import { cache } from 'react'
import type { CompanyReads, CompanyReview, MyCompany } from '@/lib/company-file'
import { api, at, ID } from '@/lib/core'
import { readEntityFunds } from '@/lib/entity-funds-read'
import { readEntityIdentity } from '@/lib/entity-identity-read'
import { readEntityOwnership } from '@/lib/entity-ownership-read'
import { readEntityPeople } from '@/lib/entity-people-read'
import { readEntityTax } from '@/lib/entity-tax-read'
import { entityKey } from '@/lib/file-key'

// Apart from `company-file.ts`, which the page's client component imports: this calls `core`
// from the server only.

async function get<T>(path: string): Promise<T | null> {
  const response = await callCore(`investor/${path}`, await caller())
  if (response.status >= 500) throw new Error(`core answered ${response.status} to a read`)
  return response.status === 200 ? ((await response.json()) as T) : null
}

/** « Vos sociétés » and the home's lines (D1 (suite) v64 1 a, 1 b, 5 a); none on a refusal. */
export const readMyCompanies = cache(
  async (): Promise<MyCompany[]> => (await get<MyCompany[]>('companies')) ?? [],
)

/**
 * The file of a firm's company, as its representative reads it (`GET holders/{id}/company-file`),
 * with the file's blocks and items and the five sections' reads, by the holder's own path. Null
 * when `core` refuses the review: not his, or not a company's.
 */
export const readCompanyFile = cache(async (holderId: string): Promise<CompanyReads | null> => {
  if (!ID.test(holderId)) return null
  const review = await get<CompanyReview>(at`holders/${holderId}/company-file`)
  if (!review) return null
  const key = entityKey(holderId)
  const [file, identity, people, ownership, tax, funds] = await Promise.all([
    api.fileById(review.fileId),
    readEntityIdentity(key),
    readEntityPeople(key),
    readEntityOwnership(key),
    readEntityTax(key),
    readEntityFunds(key),
  ])
  return {
    review,
    blocks: file?.blocks ?? [],
    requirements: file?.requirements ?? [],
    identity,
    people,
    ownership,
    tax,
    funds,
  }
})

/** A document of the company to sign, as the file stands (D1 3 a); signed, the stored piece. */
export async function readCompanyDocument(holderId: string, document: string) {
  if (!ID.test(holderId) || !ID.test(document)) return null
  const response = await callCore(
    `investor/${at`holders/${holderId}/company-file/documents/${document}`}`,
    await caller(),
  )
  if (response.status !== 200 || !response.headers.get('content-type')?.includes('pdf')) return null
  const pages = Number(response.headers.get('x-page-count'))
  return {
    bytes: new Uint8Array(await response.arrayBuffer()),
    pages: Number.isSafeInteger(pages) && pages > 0 ? pages : null,
  }
}
