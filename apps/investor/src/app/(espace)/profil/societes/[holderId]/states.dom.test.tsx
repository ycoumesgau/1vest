// #1247 under #1330 (D1 (suite) v70 `SocieteDossierSuite` 6 a to 7 a): the company's page once he
// signed or confirmed: an update in 1vest's review, then approved; approved with no subscription.
import { renderToStaticMarkup } from 'react-dom/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { CompanyReads, CompanyReview, CompanySectionView } from '@/lib/company-file'
import { texts } from '@/lib/text'

const read = vi.hoisted(() => ({ reads: null as unknown, subs: [] as unknown[] }))
vi.mock('@1vest/portal/server', () => ({ locale: async () => 'fr' }))
vi.mock('@/lib/company-file-read', () => ({ readCompanyFile: async () => read.reads }))
vi.mock('@/lib/core', async (load) => ({
  ...(await load<typeof import('@/lib/core')>()),
  api: { subscriptions: async () => read.subs, fund: async () => ({ name: 'VCE 3' }) },
}))
// The banner shown once reads the browser's memory: here, what it is given.
vi.mock('@/components/company-file', async (load) => ({
  ...(await load<typeof import('@/components/company-file')>()),
  ApprovedBanner: ({ title, text }: { title: string; text: string }) => (
    <p>
      {title} {text}
    </p>
  ),
}))
vi.mock('@/lib/text', async (load) => {
  const real = await load<typeof import('@/lib/text')>()
  return { ...real, sayer: async () => real.texts('fr') }
})
vi.mock('next/navigation', () => ({
  notFound: () => {
    throw new Error('not found')
  },
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }),
  usePathname: () => '/profil/societes/h-1',
}))

const { default: Page } = await import('./page')
const x = texts('fr')
const NADIA = { userId: 'u-nadia', name: 'Nadia Ferrand' }

const section = (
  key: CompanySectionView['key'],
  more: Partial<CompanySectionView> = {},
): CompanySectionView => ({
  key,
  state: 'unchanged',
  confirmedAt: null,
  report: null,
  corrected: null,
  answer: null,
  transmittedAt: null,
  onevest: null,
  changedAt: null,
  changedBy: null,
  before: null,
  ...more,
})

const review = (more: Partial<CompanyReview>): CompanyReview => ({
  holderId: 'h-1',
  fileId: 'f-1',
  name: 'Santerre Participations SAS',
  registrationNumber: '000000081',
  status: 'in_review',
  sentAt: '2023-09-20T09:00:00Z',
  // Its sending cleared the approval: the update says the one it started from.
  approvedAt: null,
  preparedBy: NADIA,
  signer: {
    personId: 'p-1',
    name: 'Olivier Santerre',
    role: 'legal_representative',
    powersAcceptedAt: '2023-10-02T09:00:00Z',
  },
  update: { openedAt: '2026-12-01T09:00:00Z', signs: false, approvedAt: '2023-10-02T09:00:00Z' },
  sections: [
    section('identity', {
      state: 'to_confirm',
      changedAt: '2026-12-02T09:00:00Z',
      changedBy: NADIA,
    }),
    section('ownership'),
    section('people'),
    section('tax'),
    section('funds_and_account'),
  ],
  documents: [{ key: 'beneficial_owners_declaration', version: 'v1', readAt: null }],
  signed: { at: '2026-12-15T09:12:00Z', method: 'email_code' },
  extract: {
    on: '2026-12-01',
    documentId: 'd-1',
    title: null,
    readFields: [],
    source: 'email',
    receivedOn: null,
    compared: 'match',
    replaces: null,
  },
  lock: 'status',
  ...more,
})

const page = (r: CompanyReview): CompanyReads => ({
  review: r,
  blocks: [],
  requirements: [],
  identity: null,
  people: null,
  ownership: null,
  tax: null,
  funds: null,
})

async function html() {
  const out = await Page({
    params: Promise.resolve({ holderId: 'h-1' }),
    searchParams: Promise.resolve({}),
  })
  return renderToStaticMarkup(out)
}

beforeEach(() => {
  read.subs = []
})

describe('an update in 1vest’s review (6 a, 6 b)', () => {
  it('says what changes and that the rest does not, with the update’s steps alone', async () => {
    read.reads = page(review({}))
    const out = await html()
    const checks = x.say('inv.cf.checks.extract')
    expect(out).toContain(x.say('inv.cf.review.update.title'))
    expect(out).toContain(x.say('inv.cf.review.update.text', { what: checks }))
    expect(out).toContain(x.say('inv.cf.fact.update'))
    expect(out).toContain(x.say('inv.cf.fact.changes.extract', { date: '01/12/2026' }))
    expect(out).toContain(x.say('inv.cf.fact.file.approved', { date: '02/10/2023' }))
    expect(out).toContain(x.say('inv.cf.track.update.entered'))
    expect(out).toContain(
      x.say('inv.cf.track.prepared.meta', { name: 'Nadia Ferrand', date: '02/12/2026' }),
    )
    expect(out).toContain(x.say('inv.cf.track.update.confirmed'))
    expect(out).toContain(checks.charAt(0).toUpperCase() + checks.slice(1))
    // Not the first file's steps, nor its signed documents.
    expect(out.includes(x.say('inv.cf.track.prepared'))).toBe(false)
    expect(out.includes(x.say('inv.cf.signed.title'))).toBe(false)
    // The changed block « En revue », the others unchanged since the approval.
    expect(out).toContain(x.say('inv.cf.info.changed', { date: '15/12/2026' }))
    expect(out).toContain(x.say('inv.cf.info.in_review'))
    expect(out.split(x.say('inv.cf.rest.unchanged', { date: '02/10/2023' })).length - 1).toBe(4)
  })

  it('says it was signed when the update signs (6 b)', async () => {
    read.reads = page(
      review({ update: { openedAt: '2026-12-01T09:00:00Z', signs: true, approvedAt: null } }),
    )
    expect(await html()).toContain(x.say('inv.cf.track.update.signed'))
  })
})

describe('approved (6 c, 7 a)', () => {
  const approved = (more: Partial<CompanyReview> = {}) =>
    review({
      status: 'approved',
      approvedAt: '2026-12-17T09:00:00Z',
      update: null,
      sections: [
        section('identity', { state: 'confirmed', confirmedAt: '2026-12-15T09:12:00Z' }),
        section('ownership', { state: 'confirmed', confirmedAt: '2026-12-15T09:12:00Z' }),
      ],
      ...more,
    })

  it('says the update was approved, once, when the approval closed one', async () => {
    read.reads = page(
      approved({ updateApproved: { at: '2026-12-17T09:00:00Z', sections: ['identity'] } }),
    )
    const out = await html()
    expect(out).toContain(x.say('inv.cf.update.approved.title'))
    expect(out).toContain(
      x.say('inv.cf.update.approved.text.extract', {
        date: '17/12/2026',
        company: 'Santerre Participations SAS',
      }),
    )
    expect(out.includes(x.say('inv.cf.approved.title'))).toBe(false)
  })

  it('with no subscription: no section, the last step says what comes next', async () => {
    read.reads = page(approved())
    const out = await html()
    expect(out).toContain(x.say('inv.cf.approved.title'))
    expect(out.includes('id="h-cf-subs"')).toBe(false)
    expect(out).toContain(x.say('inv.cf.track.subscriptions.none', { adviser: 'Nadia Ferrand' }))
    // The right column keeps the blocks and the signed documents.
    expect(out).toContain(x.say('inv.cf.info.title'))
    expect(out).toContain(x.say('inv.cf.signed.title'))
  })

  it('with one: the section, and the step as before', async () => {
    read.reads = page(approved())
    read.subs = [
      {
        id: 's-1',
        holderId: 'h-1',
        fundId: 'f-vce',
        status: 'awaiting_signature',
        reference: '1V-1',
        createdAt: '2026-12-18T09:00:00Z',
      },
    ]
    const out = await html()
    expect(out).toContain('id="h-cf-subs"')
    expect(out).toContain(x.say('inv.cf.track.subscriptions.meta'))
    expect(out.includes(x.say('inv.cf.info.title'))).toBe(false)
  })
})
