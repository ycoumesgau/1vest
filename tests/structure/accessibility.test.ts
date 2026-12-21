import { readdirSync, readFileSync, statSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { BRANCH_CASES } from '../../apps/investor/src/lib/branch'
import { FILE_OPEN } from '../../apps/investor/src/lib/file-context'
import { flowOf, heldPathOf } from '../../apps/investor/src/lib/journey'
import { FILE_STEPS } from '../../apps/partner/src/lib/client-file'
import { COMPANY_STEPS } from '../../apps/partner/src/lib/company-file'
// @ts-expect-error: a plain ES module of the repository's scripts, with no declarations.
import {
  judge,
  LANDS,
  matches,
  PORTALS,
  pagesFor,
  portalPage,
  ROUTES,
  SIGNED_OUT,
  STATUS,
  stepsOf,
  TAGS,
  withId,
  wrongState,
  wrongStatus,
} from '../../scripts/accessibility.mjs'
// @ts-expect-error: a plain ES module of the repository's scripts, with no declarations.
import { backofficeRead } from '../../scripts/accessibility-backoffice.mjs'
// @ts-expect-error: a plain ES module of the repository's scripts, with no declarations.
import {
  answer,
  FILE_TOKEN,
  ME,
  ME_FILE,
  ME_SALES,
  ME_UPDATE,
  SALES_TOKEN,
  startCore,
  TOKEN,
  UPDATE_TOKEN,
  unanswered,
} from '../../scripts/accessibility-core.mjs'
// @ts-expect-error: a plain ES module of the repository's scripts, with no declarations.
import {
  AUDIT_PDF,
  DOCUMENTS,
  FEED_ANSWERS,
  filePath,
  INVESTOR_IDS,
} from '../../scripts/accessibility-investor.mjs'
// @ts-expect-error: a plain ES module of the repository's scripts, with no declarations.
import { AUDIT_STEPS, partnerRead } from '../../scripts/accessibility-partner.mjs'
import { readJson, root } from './helpers'

type Known = { rule: string; target: string; page: string; issue: number; expires: string }
type Finding = { page: string; rule: string; target: string; impact: string }
const finding = (page: string, rule = 'color-contrast', target = '.iv-a'): Finding => ({
  page,
  rule,
  target,
  impact: 'serious',
})
const known = (over: Partial<Known> = {}): Known => ({
  rule: 'color-contrast',
  target: '.iv-a',
  page: 'gallery/*/*/*',
  issue: 1,
  expires: '2026-12-10',
  ...over,
})
const today = '2026-11-26'
const ids = (
  pagesFor('http://g', { investor: 'http://i', partner: 'http://p' }) as { id: string }[]
).map((p) => p.id)
const gallery = ids.filter((id) => id.startsWith('gallery/'))
const everywhere = gallery.map((id) => finding(id))

describe('the automated accessibility test', () => {
  it("audits every theme, language and width of the gallery, and each portal's routes in every theme at both widths", () => {
    // A route with a `[step]` is audited at each of its steps (PAR-24).
    const portal = (app: string) =>
      (ROUTES[app] as string[]).flatMap((route) => stepsOf(app, route)).length * 3 * 2
    expect([ids.length, gallery.length]).toEqual([12 + portal('investor') + portal('partner'), 12])
    expect(
      [
        'gallery/contrast/en/phone',
        'partner/home/dark/desktop',
        'investor/connexion/contrast/phone',
        'partner/cabinet/light/phone',
        'partner/clients-id-remplir-identite/light/desktop',
        'partner/clients-id-remplir-envoi/dark/phone',
      ].every((id) => ids.includes(id)),
    ).toBe(true)
    expect(ids.includes('partner/cabinet/dark/phone')).toBe(true)
    // PAR-24's six steps, named here rather than computed, so the count is not circular.
    expect(
      ids.filter((id) => /^partner\/clients-id-remplir-[a-z]+\/light\/desktop$/.test(id)),
    ).toHaveLength(6)
    // Every step the product has is audited, none more: a step added to PAR-24 is not left out.
    expect(AUDIT_STEPS['/clients/[id]/remplir/[step]']).toEqual(FILE_STEPS.map((s) => s.slug))
    // PAR-22's six steps likewise, on the client's company: its id filled in beside the client's.
    expect(AUDIT_STEPS['/clients/[id]/societe/[company]/[step]']).toEqual(
      COMPANY_STEPS.map((s) => s.slug),
    )
    expect(withId('partner', '/clients/[id]/societe/[company]/fiscalite')).toBe(
      '/clients/holder-audit/societe/holder-audit-company/fiscalite',
    )
    // A route by step that lists no step is refused, never audited zero times.
    expect(() => stepsOf('partner', '/autre/[step]')).toThrow('no steps listed')
    // A state's query on a route with an id: the id is filled in, the query kept (BO-63).
    const bo63 = stepsOf('backoffice', '/fonds/[id]/participations').map((r: string) =>
      withId('backoffice', r),
    )
    expect(bo63).toHaveLength(4)
    expect(bo63.every((r: string) => !r.includes('[') && r.split('?').length <= 2)).toBe(true)
    expect(bo63.some((r: string) => r.endsWith('/participations?ajouter=1'))).toBe(true)
    // D3 v154: the confirmation that deletes a line added by hand, its two parameters kept.
    expect(bo63.some((r: string) => /\?ligne=[0-9a-f-]+&supprimer=1$/.test(r))).toBe(true)
    // PAR-27's month view is audited beside its list (#439).
    expect(stepsOf('partner', '/agenda')).toEqual(['/agenda', '/agenda?vue=mois'])
    // « Ajouter à mon agenda » as a page, from either calendar of the investor (#541).
    expect(
      ['/portefeuille/calendrier', '/engagements/calendrier'].map((r) => stepsOf('investor', r)),
    ).toEqual([
      ['/portefeuille/calendrier', '/portefeuille/calendrier?agenda=1'],
      ['/engagements/calendrier', '/engagements/calendrier?agenda=1'],
    ])
  })

  it('audits the call’s page where it lands with no call, the assistant’s, and no other page elsewhere', () => {
    // One route only sends elsewhere by design: a second one is a page that fails, audited as one that means to.
    expect(LANDS).toEqual({ '/assistante/video': '/assistante' })
    const pages = pagesFor('http://g', { investor: 'http://i', partner: 'http://p' }) as {
      url: string
      lands?: string
    }[]
    const landing = pages.filter((p) => p.lands !== undefined)
    expect(landing.length).toBe(3 * 2)
    expect(
      landing.every((p) => p.lands === '/assistante' && p.url === 'http://i/assistante/video'),
    ).toBe(true)
  })

  it('audits the page of a QR code’s link that leads nowhere in its 404, and no other route but in 200', () => {
    // One route only declares a status: a second one is a page that fails, audited as one that means to.
    expect(STATUS).toEqual({ '/flux-agenda/code': 404 })
    const pages = pagesFor('http://g', { investor: 'http://i', partner: 'http://p' }) as {
      id: string
      url: string
      status?: number
    }[]
    const declared = pages.filter((p) => p.status !== undefined)
    expect(declared.length).toBe(2 * 3 * 2)
    expect(declared.every((p) => p.status === 404 && p.url.endsWith('/flux-agenda/code'))).toBe(
      true,
    )
    // The run takes exactly that status for that page, and a success for any other.
    const [gone, other] = [declared[0], pages.find((p) => p.id.startsWith('investor/documents/'))]
    expect(
      [200, 404, 500].map((status) => [wrongStatus(gone, status), wrongStatus(other, status)]),
    ).toEqual([
      [true, false],
      [false, true],
      [true, true],
    ])
  })

  it('reaches a signed-in page with the session, a signed-out one without, the link with a token', () => {
    const at = (route: string) => portalPage('http://i', route)
    expect(at('/documents').cookies).toEqual([
      { name: 'iv_session', value: TOKEN, url: 'http://i' },
    ])
    expect(at('/connexion').cookies).toEqual([])
    expect(at('/connexion/code').cookies.map((c: { name: string }) => c.name)).toEqual([
      'iv_signin',
    ])
    expect(at('/auth/link').url).toBe('http://i/auth/link?token=audit')
    // INV-03: the landing signed out with its token, its code with the invitation's cookie.
    expect(at('/invitation?token=abc').cookies).toEqual([])
    expect(at('/invitation/code').cookies.map((c: { name: string }) => c.name)).toEqual([
      'iv_invitation',
    ])
    // A client whose file is still to make: the file on its own and the direct order's steps
    // with her session; the advised order's journey with the other.
    const token = (route: string) => at(withId('investor', route)).cookies[0]?.value
    expect(token('/dossier/identite')).toBe(FILE_TOKEN)
    expect(token('/souscrire/[id]/identite')).toBe(FILE_TOKEN)
    expect(token('/souscrire/[id]/test')).toBe(FILE_TOKEN)
    expect(token('/souscrire/[id]/signature')).toBe(TOKEN)
    expect(token('/souscrire/[id]/fonds/autre-situation')).toBe(TOKEN)
    // INV-106, drawn for a client whose update is open: her session; INV-101 keeps the other.
    expect(token('/profil/dossier/mise-a-jour')).toBe(UPDATE_TOKEN)
    expect(token('/profil/dossier')).toBe(TOKEN)
    // INV-27 and INV-25 under Portefeuille: a retail holder's session (an LP team is sent to
    // Engagements); under Engagements: the LP team's.
    expect(token('/portefeuille/calendrier')).toBe(UPDATE_TOKEN)
    expect(token('/portefeuille/calendrier/[id]')).toBe(UPDATE_TOKEN)
    expect(token('/engagements/calendrier')).toBe(TOKEN)
    expect(token('/engagements/calendrier/[id]')).toBe(TOKEN)
    // BO-23 is the sales side's alone: its page with the sales session, BO-20 with the other.
    const staff = (route: string) => at(route).cookies[0]?.value
    expect(staff('/souscriptions/inviter')).toBe(SALES_TOKEN)
    expect(staff('/souscriptions')).toBe(TOKEN)
  })

  it('serves the sales session its own profile, and BO-23 its read', () => {
    const key = 'k'.repeat(48)
    const as = (path: string) =>
      answer(
        'GET',
        `/v1/backoffice/${path}`,
        { 'x-portal-key': key, authorization: `Bearer ${SALES_TOKEN}` },
        key,
      )
    expect(as('me')?.body).toEqual(ME_SALES)
    expect(ME_SALES.staffRoles).toEqual(['sales'])
    const read = as('lp-invitations')
    expect(read?.status).toBe(200)
    expect([...new Set(read?.body.rows.map((r: { state: string }) => r.state))].sort()).toEqual([
      'accepted',
      'expired',
      'revoked',
      'sent',
      'to_invite',
    ])
  })

  it('answers the app’s store links, so /application is audited with its choices (#1107)', () => {
    const key = 'k'.repeat(48)
    const read = answer('GET', '/v1/app-links', { 'x-portal-key': key }, key)
    expect(read?.status).toBe(200)
    expect([read?.body.ios, read?.body.android].every((v) => /^https:\/\//.test(v))).toBe(true)
  })

  it('serves the update session a holder whose update is open, every read answered', () => {
    const key = 'k'.repeat(48)
    const as = (path: string) =>
      answer(
        'GET',
        `/v1/investor/${path}`,
        { 'x-portal-key': key, authorization: `Bearer ${UPDATE_TOKEN}` },
        key,
      )
    expect(as('me')?.body).toEqual(ME_UPDATE)
    const [grant] = ME_UPDATE.grants
    const file = as(`holders/${grant?.targetId}/file`)?.body
    expect([file.status, file.update?.sentAt, file.update?.change?.kind]).toEqual([
      'update_due',
      null,
      'country',
    ])
    // The state INV-106 draws: the proof and the new self-certification still owed, and a
    // country she does not hold yet, so the tax block is proposed anew.
    const owed = (kind: string) =>
      file.requirements.some(
        (r: { kind: string; status: string }) => r.kind === kind && r.status === 'requested',
      )
    expect([owed('proof_of_address'), owed('tax_self_certification')]).toEqual([true, true])
    const tax = file.blocks.find((b: { kind: string }) => b.kind === 'tax_residence')
    expect(
      tax.data.residences.some(
        (r: { country: string }) => r.country === file.update.change.residenceCountry,
      ),
    ).toBe(false)
    expect(as(`holders/${grant?.targetId}`)?.status).toBe(200)
  })

  it('serves the file session a holder whose file is still to make, the one of the direct order', () => {
    const key = 'k'.repeat(48)
    const as = (token: string, path: string) =>
      answer(
        'GET',
        `/v1/investor/${path}`,
        { 'x-portal-key': key, authorization: `Bearer ${token}` },
        key,
      )
    const me = as(FILE_TOKEN, 'me')?.body
    expect(me).toEqual(ME_FILE)
    expect(as(TOKEN, 'me')?.body).toEqual(ME.investor)
    const holders = me.grants
      .filter((g: { scope: string }) => g.scope === 'holder')
      .map((g: { targetId: string }) => g.targetId)
    for (const holder of holders.slice(0, 2)) {
      const file = as(FILE_TOKEN, `holders/${holder}/file`)?.body
      expect([FILE_OPEN.includes(file.status), file.approvedAt]).toEqual([true, null])
    }
    // The direct order's steps read her own order, of her second holder: not the file on its own.
    const id = new URL(
      portalPage('http://i', withId('investor', '/souscrire/[id]/identite')).url,
    ).pathname.split('/')[2]
    const order = as(FILE_TOKEN, `subscriptions/${id}`)?.body
    const direct = order.holderId
    expect([holders.includes(direct), direct === holders[0]]).toEqual([true, false])
    // Her answers (a United States person, a Swiss account) hold the order, as core would.
    expect(heldPathOf(order)).toBe(`/souscrire/${id}/dossier-envoye`)
  })

  it('audits the order held with the team (D1 v215) as core says it: blocked, its file sent after it', () => {
    const key = 'k'.repeat(48)
    const as = (path: string) =>
      answer(
        'GET',
        `/v1/investor/${path}`,
        { 'x-portal-key': key, authorization: `Bearer ${FILE_TOKEN}` },
        key,
      )?.body
    const url = portalPage('http://i', withId('investor', '/souscrire/[id]/dossier-envoye')).url
    expect(
      portalPage('http://i', withId('investor', '/souscrire/[id]/dossier-envoye')).cookies[0]
        ?.value,
    ).toBe(FILE_TOKEN)
    const sub = as(`subscriptions/${new URL(url).pathname.split('/')[2]}`)
    const file = as(`holders/${sub.holderId}/file`)
    // The portal's own rules on the stand-in's answers: held here, on the direct rail.
    expect([
      heldPathOf(sub) === new URL(url).pathname,
      flowOf(sub, file),
      ME_FILE.grants.some((g: { targetId: string }) => g.targetId === sub.holderId),
      FILE_OPEN.includes(file.status),
    ]).toEqual([true, 'direct', true, false])
  })

  it('audits the advised order core holds (D1 v217) in the signed-in session, with no signature open', () => {
    const key = 'k'.repeat(48)
    const page = portalPage('http://i', withId('investor', '/souscrire/[id]/avec-votre-conseiller'))
    const id = new URL(page.url).pathname.split('/')[2]
    const sub = answer(
      'GET',
      `/v1/investor/subscriptions/${id}`,
      { 'x-portal-key': key, authorization: `Bearer ${TOKEN}` },
      key,
    )?.body
    expect([
      page.cookies[0]?.value === TOKEN,
      heldPathOf(sub) === new URL(page.url).pathname,
      sub.status,
      sub.actions.includes('sign'),
    ]).toEqual([true, true, 'awaiting_signature', false])
  })

  it('audits the direct rail with every piece filed and named, the file on its own with none', () => {
    const key = 'k'.repeat(48)
    const as = (path: string) =>
      answer(
        'GET',
        `/v1/investor/${path}`,
        { 'x-portal-key': key, authorization: `Bearer ${FILE_TOKEN}` },
        key,
      )
    const id = new URL(
      portalPage('http://i', withId('investor', '/souscrire/[id]/banque')).url,
    ).pathname.split('/')[2]
    const pieces = (holder: string) => {
      const blocks = as(`holders/${holder}/file`)?.body.blocks as {
        kind: string
        data: Record<string, Record<string, unknown> | undefined>
      }[]
      const of = (kind: string) => blocks.find((b) => b.kind === kind)?.data ?? {}
      return [
        of('identity').idDocument?.documentId,
        of('identity').idDocument?.backDocumentId,
        of('contact').proof?.documentId,
        of('bank_details').documentId,
      ]
    }
    const named = (holder: string) =>
      ((as(`holders/${holder}/documents`)?.body ?? []) as { id: string }[]).map((d) => d.id)
    const direct = as(`subscriptions/${id}`)?.body.holderId
    const held = pieces(direct)
    expect(held.every((p) => typeof p === 'string')).toBe(true)
    expect(held.every((p) => named(direct).includes(p))).toBe(true)
    const alone = ME_FILE.grants[0]?.targetId ?? ''
    expect(pieces(alone).some((p) => p !== undefined)).toBe(false)
  })

  it('audits INV-51 with another situation chosen, so its box and its request are drawn', () => {
    const url = new URL(
      portalPage('http://i', withId('investor', '/souscrire/[id]/fonds/autre-situation')).url,
    )
    const cas = url.searchParams.get('cas') ?? ''
    expect([(BRANCH_CASES as readonly string[]).includes(cas), cas === 'alone']).toEqual([
      true,
      false,
    ])
  })

  it("answers a portal's shell and the investor and partner screens from the stand-in for core, and nothing else", () => {
    const key = 'k'.repeat(48)
    const as = (headers: Record<string, string>, method = 'GET', path = '/v1/partner/me') =>
      answer(method, path, headers, key)
    const signed = { 'x-portal-key': key, authorization: `Bearer ${TOKEN}` }
    expect(as(signed)?.status).toBe(200)
    expect(as({ ...signed, 'x-portal-key': 'other' })).toBe(null)
    expect(as({ 'x-portal-key': key })?.status).toBe(401)
    expect(as(signed, 'POST')).toBe(null)
    // The partner screens' reads (#136) are answered, signed in only; any other domain read,
    // and a partner path the fixtures do not hold, is refused.
    expect(as(signed, 'GET', '/v1/partner/subscriptions')?.status).toBe(200)
    expect(as({ 'x-portal-key': key }, 'GET', '/v1/partner/subscriptions')?.status).toBe(401)
    expect(as(signed, 'POST', '/v1/partner/subscriptions')).toBe(null)
    expect(as(signed, 'GET', '/v1/partner/holders/someone-else')).toBe(null)
    expect(as(signed, 'GET', '/v1/investor/nothing-held')).toBe(null)
    expect(as(signed, 'GET', '/v1/backoffice/nothing-held')?.status).toBe(404)
    expect(as({ 'x-portal-key': key }, 'GET', '/v1/auth/backoffice/profiles')?.status).toBe(200)
    // The investor screens' reads (#137): answered signed in only; another object, a write and
    // another audience's read of the same path are refused.
    const order = `/v1/investor/subscriptions/${INVESTOR_IDS.order}`
    expect(as(signed, 'GET', order)?.status).toBe(200)
    expect(as({ 'x-portal-key': key }, 'GET', order)?.status).toBe(401)
    expect(as({ ...signed, 'x-portal-key': 'other' }, 'GET', order)).toBe(null)
    expect(as(signed, 'POST', order)).toBe(null)
    expect(as(signed, 'GET', '/v1/investor/subscriptions/someone-else')).toBe(null)
    expect(as(signed, 'GET', `/v1/partner/subscriptions/${INVESTOR_IDS.order}`)).toBe(null)
    // Only the fixtures' own reads, never what an object inherits.
    for (const inherited of ['constructor', 'toString', '__proto__'])
      expect(as(signed, 'GET', `/v1/investor/${inherited}`)).toBe(null)
    // Claire's list of conversations (#436): none, signed in only; one conversation is not held.
    for (const audience of ['investor', 'partner', 'backoffice']) {
      const list = `/v1/${audience}/assistant/conversations`
      expect(as(signed, 'GET', list)).toEqual({ status: 200, body: [] })
      expect(as({ 'x-portal-key': key }, 'GET', list)?.status === 200).toBe(false)
      expect(as(signed, 'GET', `${list}/x`)?.status === 200).toBe(false)
    }
    // The homes' pinned views (#447): none, signed in only, and never the back office's.
    for (const audience of ['investor', 'partner']) {
      const pins = `/v1/${audience}/assistant/pins`
      expect(as(signed, 'GET', pins)).toEqual({ status: 200, body: { items: [] } })
      expect(as({ 'x-portal-key': key }, 'GET', pins)?.status === 200).toBe(false)
      expect(as(signed, 'GET', `${pins}/x/pdf`)?.status === 200).toBe(false)
    }
    expect(as(signed, 'GET', '/v1/backoffice/assistant/pins')?.status === 200).toBe(false)
  })

  it('serves over HTTP its closed list only, as a property of every path and caller', async () => {
    const key = 'k'.repeat(48)
    const server = await startCore(key)
    const { port } = server.address() as { port: number }
    try {
      const signed = { 'x-portal-key': key, authorization: `Bearer ${TOKEN}` }
      const callers: Record<string, Record<string, string>> = {
        none: {},
        key: { 'x-portal-key': key },
        session: { authorization: `Bearer ${TOKEN}` },
        signed,
      }
      const ids = [...Object.values(INVESTOR_IDS), 'someone-else']
      const paths = [
        '/',
        '/v1/investor/constructor',
        ...ids.flatMap((id) => [
          filePath(id),
          `/v1/investor/documents/${id}`,
          `/v1/investor/subscriptions/${id}`,
          `/v1/investor/subscriptions/${id}/form`,
        ]),
      ]
      const form = `/v1/investor/subscriptions/${INVESTOR_IDS.journey}/form`
      // A download address for a fixture document only, signed in only: not read from `answer`.
      const download = (path: string, who: string) => {
        const id = /^\/v1\/investor\/documents\/(.+)$/.exec(path)?.[1]
        if (!id) return undefined
        if (who === 'signed') return DOCUMENTS.includes(id) ? 200 : 404
        return who === 'key' && DOCUMENTS.includes(id) ? 401 : 404
      }
      for (const path of paths)
        for (const [who, headers] of Object.entries(callers)) {
          const status = (await fetch(`http://127.0.0.1:${port}${path}`, { headers })).status
          // A fixture document's file, as storage serves a signed address; the journey's form
          // to the key and the session; then exactly what `answer` grants.
          const expected = DOCUMENTS.some((id) => path === filePath(id))
            ? 200
            : path === form
              ? who === 'signed'
                ? 200
                : 404
              : (download(path, who) ??
                answer('GET', path, { ...headers, host: `127.0.0.1:${port}` }, key)?.status ??
                404)
          expect(`${who} ${path} ${status}`).toBe(`${who} ${path} ${expected}`)
        }
    } finally {
      server.close()
    }
  })

  it('reaches each investor route with an [id] at an object the stand-in answers', () => {
    const key = 'k'.repeat(48)
    const signed = { 'x-portal-key': key, authorization: `Bearer ${TOKEN}`, host: 'core' }
    const read = (path: string) => answer('GET', `/v1/investor/${path}`, signed, key)
    // The session's holder, as the portal finds it: its first holder grant.
    const holder = ME.investor.grants.find((g: { scope: string }) => g.scope === 'holder')?.targetId
    const dynamic = (ROUTES.investor as string[]).filter((route) => route.includes('['))
    expect(dynamic.length).toBe(51)
    for (const route of dynamic) {
      const url: string = portalPage('http://i', withId('investor', route)).url
      const [, top, id, , child] = new URL(url).pathname.split('/')
      expect([route, url.includes('[')]).toEqual([route, false])
      // A fund's page (INV-31) reads the fund itself.
      if (route === '/souscrire/fonds/[id]') {
        expect(read(`funds/${new URL(url).pathname.split('/')[3]}`)?.status).toBe(200)
        continue
      }
      // MOB-06's phone page reads its capture link, anonymously, with the portal's key alone.
      if (route === '/capture/[token]') {
        const token = new URL(url).pathname.split('/')[2]
        expect(
          answer('GET', `/v1/capture/${token}`, { 'x-portal-key': key, host: 'core' }, key)?.status,
        ).toBe(200)
        expect(
          answer('GET', `/v1/capture/${'z'.repeat(43)}`, { 'x-portal-key': key, host: 'core' }, key)
            ?.status,
        ).toBe(404)
        continue
      }
      // The answer page of a request on her file (#934) reads the request, on the session's file.
      if (route === '/profil/dossier/demandes/[id]') {
        const request = read(`requests/${new URL(url).pathname.split('/')[4]}`)
        expect(request?.body.investorFileId).toBe(read(`holders/${holder}/file`)?.body.id)
        expect(request?.body.addresseeRole).toBe('investor')
        expect(request?.body.addresseeUserId).toBe(ME.investor.user.id)
        continue
      }
      // A company's file (#1247): the representative's review, open; to confirm, else to sign.
      if (route.startsWith('/profil/societes/[holderId]')) {
        const company = read(`holders/${new URL(url).pathname.split('/')[3]}/company-file`)?.body
        expect([route, company.lock, company.signer.role]).toEqual([
          route,
          route.endsWith('/signer') ? 'documents' : 'sections',
          'legal_representative',
        ])
        expect(
          (read('companies')?.body ?? []).some(
            (c: { holderId: string }) => c.holderId === company.holderId,
          ),
        ).toBe(true)
        // Every read the page draws answers: a missing one would draw a block empty, unseen.
        const sections = ['identity', 'people', 'ownership', 'tax', 'funds'].map(
          (s) => read(`holders/${company.holderId}/entity-file/${s}`)?.status,
        )
        expect([read(`files/${company.fileId}`)?.status, ...sections]).toEqual(Array(6).fill(200))
        continue
      }
      // A redemption request (INV-26) reads the request itself.
      if (route === '/portefeuille/rachats/[id]') {
        expect(read(`redemption-requests/${new URL(url).pathname.split('/')[3]}`)?.status).toBe(200)
        continue
      }
      // The tunnel's phase 1 (INV-60) reads the order's tunnel and its entities to choose.
      if (route === '/engagement/[id]/entite') {
        const order = new URL(url).pathname.split('/')[2]
        expect([
          read(`subscriptions/${order}/tunnel`)?.status,
          read(`subscriptions/${order}/vehicle`)?.body.choosing,
        ]).toEqual([200, true])
        continue
      }
      // The tunnel's phase 2 (INV-61) reads the tunnel, phase 2 open, and the entity's file.
      if (route === '/engagement/[id]/dossier') {
        const order = new URL(url).pathname.split('/')[2]
        const tunnel = read(`subscriptions/${order}/tunnel`)?.body
        expect([
          tunnel.phases.find((p: { key: string }) => p.key === 'entity_file').state !== 'locked',
          read(`subscriptions/${order}/entity-file`)?.body.sections.length,
          // The reader fills it: the menu and the filter are audited (D1 (suite) v20 point 1).
          read(`subscriptions/${order}/entity-file`)?.body.canFill,
        ]).toEqual([true, 5, true])
        continue
      }
      // INV-62, a section of phase 2: the tunnel, the file the reader fills, its identity read.
      if (route === '/engagement/[id]/dossier/identite') {
        const order = new URL(url).pathname.split('/')[2]
        expect([
          read(`subscriptions/${order}/entity-file`)?.body.canFill,
          // The reader may answer: the form is the variant audited, not the list sent.
          read(`subscriptions/${order}/entity-file/identity`)?.body.can.fill,
        ]).toEqual([true, true])
        continue
      }
      // INV-63, the ownership graph of the same file: a link read still to validate, its gestures
      // audited; the register's officer reportable from the identity read.
      if (route === '/engagement/[id]/dossier/detention') {
        const order = new URL(url).pathname.split('/')[2]
        const own = read(`subscriptions/${order}/entity-file/ownership`)?.body
        expect([
          own.canFill,
          own.open,
          own.proposals.length > 0,
          own.links.some((l: { can: { validate: boolean } }) => l.can.validate),
          read(`subscriptions/${order}/entity-file/identity`)?.body.can.report,
        ]).toEqual([true, true, true, true, true])
        continue
      }
      // INV-64, the people of the same file: a card owes its piece, the zone is audited.
      if (route === '/engagement/[id]/dossier/personnes') {
        const order = new URL(url).pathname.split('/')[2]
        const people = read(`subscriptions/${order}/entity-file/people`)?.body
        expect([
          people.canFill,
          people.persons.some((p: { can: { provide: boolean } }) => p.can.provide),
        ]).toEqual([true, true])
        continue
      }
      // INV-66, the source of funds of the same file: its form open to the reader, payers listed;
      // what the page reads first is there (no type ties this fixture to `EntityFunds`).
      if (route === '/engagement/[id]/dossier/origine') {
        const order = new URL(url).pathname.split('/')[2]
        const funds = read(`subscriptions/${order}/entity-file/funds`)?.body
        expect([
          funds.can.fill,
          funds.payersState,
          funds.account.mode,
          funds.section?.key,
          funds.section?.state,
          Array.isArray(funds.section?.items),
          Array.isArray(funds.payers) && funds.payers.length > 0,
          Array.isArray(funds.missing) && funds.missing.length > 0,
          typeof funds.answers === 'object' && funds.answers !== null,
        ]).toEqual([true, 'listed', 'read', 'funds_and_account', 'open', true, true, true, true])
        continue
      }
      // INV-65, the tax section of the same file: its read, a passive entity's persons listed.
      if (route === '/engagement/[id]/dossier/fiscalite') {
        const order = new URL(url).pathname.split('/')[2]
        const tax = read(`subscriptions/${order}/entity-file/tax`)?.body
        expect([tax.taxStatus, tax.controlling.state, tax.can.fill]).toEqual([
          'passive_nfe',
          'list',
          true,
        ])
        continue
      }
      // INV-65's form, signed by the reader: the form sent to her, hers to sign.
      if (route === '/engagement/[id]/dossier/fiscalite/signer') {
        const order = new URL(url).pathname.split('/')[2]
        const tax = read(`subscriptions/${order}/entity-file/tax`)?.body
        expect([tax.form.state, tax.form.signer.you, tax.can.sign]).toEqual(['sent', true, true])
        continue
      }
      // The tunnel's phase 3 (INV-67) reads the order, its tunnel at phase 3, its entity chosen.
      if (route === '/engagement/[id]/engagement') {
        const order = new URL(url).pathname.split('/')[2]
        expect([
          read(`subscriptions/${order}`)?.status,
          read(`subscriptions/${order}/tunnel`)?.body.current,
          read(`subscriptions/${order}/vehicle`)?.body.chosen,
          // The reader fills it: the editable variant is the one audited (#721 point 20).
          read(`subscriptions/${order}/tunnel`)?.body.commitment.can.fill,
        ]).toEqual([200, 'commitment', 'audit-entity-new', true])
        continue
      }
      // The tunnel's phase 4 (INV-68): the order, its tunnel at phase 4, its signatories.
      if (route === '/engagement/[id]/signatures') {
        const order = new URL(url).pathname.split('/')[2]
        expect([
          read(`subscriptions/${order}`)?.status,
          read(`subscriptions/${order}/tunnel`)?.body.current,
          read(`subscriptions/${order}/signatories`)?.body.rule.needed,
          // Offices as core's codes, and the file's summary: both drawn on the audited page.
          read(`subscriptions/${order}/signatories`)?.body.signers[0].role,
          Boolean(read(`subscriptions/${order}/signatories`)?.body.fileSummary),
        ]).toEqual([200, 'signatures', 2, 'president', true])
        continue
      }
      // INV-65's form outside any order (#1176): sent to the reader, who is not of the entity's
      // group, hers to sign; the page is the signer's, not a redirect.
      if (route === '/entites/[holderId]/dossier/fiscalite/signer') {
        const entity = new URL(url).pathname.split('/')[2]
        const tax = read(`holders/${entity}/entity-file/tax`)?.body
        expect([
          read('client-groups/group-quercine')?.body.entities.some(
            (e: { holderId: string }) => e.holderId === entity,
          ),
          read(`holders/${entity}/entity-file`)?.body.subscriptionId,
          tax.subscriptionId,
          tax.form.state,
          tax.form.signer.you,
          tax.can.sign,
        ]).toEqual([false, null, null, 'sent', true, true])
        continue
      }
      // An entity's own file outside any order (#1176): an entity of the group, read by its holder.
      if (route.startsWith('/entites/[holderId]/dossier')) {
        const entity = new URL(url).pathname.split('/')[2]
        const section = route.split('/')[4]
        const sub = section
          ? {
              identite: 'identity',
              personnes: 'people',
              fiscalite: 'tax',
              origine: 'funds',
              detention: 'ownership',
            }[section]
          : null
        expect([
          route,
          read('client-groups/group-quercine')?.body.entities.some(
            (e: { holderId: string }) => e.holderId === entity,
          ),
          read(`holders/${entity}/entity-file${sub ? `/${sub}` : ''}`)?.body.subscriptionId,
        ]).toEqual([route, true, null])
        continue
      }
      // One entity's line in one fund (INV-21 for an LP team) is a line of its group's read.
      if (route === '/engagements/[entite]/[fonds]') {
        const [, , entity, fund] = new URL(url).pathname.split('/')
        expect(
          read('client-groups/group-quercine')?.body.lines.some(
            (l: { holderId: string; fund: { id: string } }) =>
              l.holderId === entity && l.fund.id === fund,
          ),
        ).toBe(true)
        continue
      }
      // INV-71: an entity's open update, an entity of the group the reader reads.
      if (route === '/entites/[holderId]/mise-a-jour') {
        const entity = new URL(url).pathname.split('/')[2]
        expect([
          read(`holders/${entity}/entity-file/update`)?.body.cards.length,
          // The page sends one who may not fill the file back to « Entités ».
          read(`holders/${entity}/entity-file/update`)?.body.mayAct,
          read('client-groups/group-quercine')?.body.entities.some(
            (e: { holderId: string }) => e.holderId === entity,
          ),
        ]).toEqual([5, true, true])
        continue
      }
      // A consultation (INV-28) of her team's assemblies reads the consultation itself.
      if (route === '/engagements/assemblees/[id]') {
        expect(read(`consultations/${new URL(url).pathname.split('/')[3]}`)?.status).toBe(200)
        continue
      }
      // A date of her calendar (INV-25), or of her team's under Engagements, reads that date.
      if (route === '/portefeuille/calendrier/[id]' || route === '/engagements/calendrier/[id]') {
        expect(read(`calendar/${new URL(url).pathname.split('/')[3]}`)?.status).toBe(200)
        continue
      }
      const object =
        top === 'portefeuille'
          ? read(`holders/${holder}/positions`)?.body.positions.some(
              (p: { id: string }) => p.id === id,
            )
          : top === 'documents'
            ? read(`funds/${INVESTOR_IDS.fund}`)?.body.documents.some(
                (d: { id: string }) => d.id === id,
              )
            : read(`subscriptions/${id}`)?.status === 200
      expect([route, object]).toEqual([route, true])
      if (route.includes('[requestId]'))
        expect([route, read(`requests/${child}`)?.body.subscriptionId]).toEqual([route, id])
      // A document's page reads its file: the download address is the stand-in's PDF.
      if (top === 'documents')
        expect(read(`documents/${id}`)?.body.url).toBe(`http://core${filePath(id)}`)
      // An order's screens name who prepared it, from its history.
      if (top !== 'documents' && top !== 'portefeuille')
        expect([route, read(`subscriptions/${id}/timeline`)?.body[0]?.action]).toEqual([
          route,
          'subscription.created',
        ])
    }
    expect(/\/Type \/Pages .*\/Count 1/.test(AUDIT_PDF)).toBe(true)
    // The journey's steps reach an order in its journey; its confirmation, a signed one.
    const status = (route: string) => {
      const id = new URL(portalPage('http://i', withId('investor', route)).url).pathname.split(
        '/',
      )[2]
      const sub = read(`subscriptions/${id}`)?.body
      return [sub.status, Boolean(sub.signedAt)]
    }
    // The file's steps (INV-40 to INV-48) reach a direct order whose holder's file is a draft.
    const FILE_STEPS = [
      '/souscrire/[id]/avant-de-commencer',
      '/souscrire/[id]/identite',
      '/souscrire/[id]/coordonnees',
      '/souscrire/[id]/situation',
      '/souscrire/[id]/residence-fiscale',
      '/souscrire/[id]/banque',
      '/souscrire/[id]/test',
      '/souscrire/[id]/recapitulatif',
      // After INV-48, the order held with the team (D1 v215): still with her.
      '/souscrire/[id]/dossier-envoye',
    ]
    for (const route of dynamic.filter((r) => r.startsWith('/souscrire/[id]')))
      expect([route, ...status(route)]).toEqual(
        route === '/souscrire/[id]/confirmation'
          ? [route, 'approved', true]
          : FILE_STEPS.includes(route)
            ? [route, 'awaiting_investor', false]
            : [route, 'awaiting_signature', false],
      )
    for (const route of FILE_STEPS) {
      const id = new URL(portalPage('http://i', withId('investor', route)).url).pathname.split(
        '/',
      )[2]
      const sub = read(`subscriptions/${id}`)?.body
      expect([route, sub.channel, read(`holders/${sub.holderId}/file`)?.body.approvedAt]).toEqual([
        route,
        'direct',
        null,
      ])
    }
    // The signature step has documents to read, one read and two not yet, the form unstored.
    const journey = new URL(
      portalPage('http://i', withId('investor', '/souscrire/[id]/signature')).url,
    ).pathname.split('/')[2]
    const readings = read(`subscriptions/${journey}/readings`)?.body.documents
    expect(
      readings.map((d: { readAt: string | null; documentId: string | null }) => [
        Boolean(d.readAt),
        Boolean(d.documentId),
      ]),
    ).toEqual([
      [true, true],
      [false, true],
      [false, false],
    ])
  })

  it('answers the window’s three calls to « Ajouter à mon agenda », invented, to a session only (#541)', () => {
    const key = 'k'.repeat(48)
    const headers = { 'x-portal-key': key, authorization: `Bearer ${UPDATE_TOKEN}` }
    const call = (method: string, path: string, h: Record<string, string> = headers) => {
      const reply = answer(method, `/v1/investor/calendar/feed${path}`, h, key)
      return [
        reply?.status ?? null,
        unanswered(method, `/v1/investor/calendar/feed${path}`, h, key, reply),
      ]
    }
    expect([
      call('POST', ''),
      call('GET', '/preview'),
      call('POST', '/links'),
      call('POST', '/renew'),
      call('GET', ''),
      call('POST', '/preview'),
      call('POST', '', { 'x-portal-key': key }),
    ]).toEqual([
      [200, false],
      [200, false],
      [201, false],
      [null, true],
      [null, true],
      [null, true],
      [401, false],
    ])
    // A token of the feed's shape that reaches nothing, a link's token, no address of any kind.
    const { token } = FEED_ANSWERS['POST calendar/feed'].body
    expect(/^[A-Za-z0-9_-]{22}\.[A-Za-z0-9_-]{43}$/.test(token)).toBe(true)
    expect(/^[A-Za-z0-9_-]{43}$/.test(FEED_ANSWERS['POST calendar/feed/links'].body.token)).toBe(
      true,
    )
    expect(/https?:|@|\.(fr|com|app)\b/.test(JSON.stringify(FEED_ANSWERS))).toBe(false)
  })

  it("fails a page on a partner read the stand-in does not answer, not on the shell's or a signed-out one", () => {
    const key = 'k'.repeat(48)
    const signed = { 'x-portal-key': key, authorization: `Bearer ${TOKEN}` }
    const missed = (path: string, headers: Record<string, string> = signed) =>
      unanswered('GET', path, headers, key, answer('GET', path, headers, key)) as boolean
    expect([
      missed('/v1/partner/dashboard'),
      missed('/v1/partner/holders'),
      missed('/v1/partner/me'),
      missed('/v1/partner/dictation'),
      missed('/v1/partner/holders/someone-else'),
      missed('/v1/partner/dashboard-renamed'),
      missed('/v1/partner/holders', { 'x-portal-key': key }),
      missed('/v1/partner/assistant/conversations'),
      missed('/v1/partner/assistant/conversations/x'),
      missed('/v1/investor/assistant/pins'),
      missed('/v1/partner/assistant/pins'),
    ]).toEqual([false, false, false, false, true, true, false, false, true, false, false])
    // A file step's read under the file session: its pieces' names, never a silent 404.
    const filing = { 'x-portal-key': key, authorization: `Bearer ${FILE_TOKEN}` }
    expect([
      missed('/v1/investor/holders/audit-holder-new/documents', filing),
      missed('/v1/investor/holders/audit-holder-direct/documents', filing),
      missed('/v1/investor/holders/audit-holder-none/documents', filing),
      missed('/v1/investor/holders/audit-holder-none/documents'),
    ]).toEqual([false, false, true, false])
    // INV-106's reads under the update session: the same, never a silent 404.
    const updating = { 'x-portal-key': key, authorization: `Bearer ${UPDATE_TOKEN}` }
    expect([
      missed('/v1/investor/holders/audit-holder-update/file', updating),
      missed('/v1/investor/holders/audit-holder-none/documents', updating),
    ]).toEqual([false, true])
  })

  it("draws PAR-27, PAR-10 and PAR-25 with a firm's redemption among their dates (#439)", () => {
    const { items } = partnerRead('/v1/partner/calendar').body as {
      items: { kind: string; units: unknown; amount: unknown }[]
    }
    const kinds = new Set(items.map((i) => i.kind))
    expect(['distribution', 'file_update', 'redemption'].every((k) => kinds.has(k))).toBe(true)
    // In units, its amount « à confirmer »: the row the firm's totals leave out.
    expect(
      items.some((i) => i.kind === 'redemption' && i.units !== null && i.amount === null),
    ).toBe(true)
  })

  it('reaches BO-51’s tabs on a firm that draws each of them (#572)', () => {
    const tabs = (ROUTES.backoffice ?? []).filter((r: string) => r.startsWith('/partenaires/[id]'))
    expect(tabs.length).toBe(7)
    for (const route of tabs) {
      const id = withId('backoffice', route).split('/')[2]
      const read = route.split('/')[3]
      // Each tab's own read answers, so that the tab is drawn, never its « indisponible » block.
      expect([route, backofficeRead(`/v1/backoffice/firms/${id}`).status]).toEqual([route, 200])
      if (read === 'conseillers' || read === 'clients') {
        const path = `firms/${id}/${read === 'conseillers' ? 'advisers' : 'clients'}`
        const body = backofficeRead(`/v1/backoffice/${path}`).body
        expect([route, (Array.isArray(body) ? body : (body.clients ?? [])).length > 0]).toEqual([
          route,
          true,
        ])
      }
      if (read === 'remuneration') {
        // A statement held by the account alone, and the attestation received with its list.
        const body = backofficeRead(`/v1/backoffice/firms/${id}/remuneration`).body as {
          statements: { holdReasons: string[] }[]
          attestation: { status: string; list: unknown[] } | null
          billing: { state: string }
        }
        expect([
          body.statements.some((s) => s.holdReasons.join() === 'bank_details_unverified'),
          body.attestation?.status === 'sent' && body.attestation.list.length > 0,
          body.billing.state,
        ]).toEqual([true, true, 'to_check'])
      }
      if (read === 'historique') {
        // Lines of each « Par » and a day of effect: the table is drawn, not an empty state.
        const body = backofficeRead(`/v1/backoffice/firms/${id}/history`).body as {
          items: { by: string }[]
        }
        expect([route, [...new Set(body.items.map((l) => l.by))].sort()]).toEqual([
          route,
          ['auto', 'firm', 'onevest'],
        ])
      }
    }
    // « Souscriptions » on a firm with an order in progress: BO-20's rows are audited in it.
    const firm = withId('backoffice', '/partenaires/[id]/souscriptions').split('/')[2]
    const { items } = backofficeRead('/v1/backoffice/subscriptions').body as {
      items: { adviserFirmId: string | null; channel: string; status: string }[]
    }
    expect(
      items.some(
        (s) =>
          s.adviserFirmId === firm &&
          s.channel !== 'direct' &&
          !['draft', 'units_issued', 'rejected', 'cancelled', 'commitment_confirmed'].includes(
            s.status,
          ),
      ),
    ).toBe(true)
    expect(backofficeRead(`/v1/backoffice/firms/${firm}/issued`).status).toBe(200)
  })

  it('reaches each route with an [id] with an object in the state the route draws', () => {
    const key = 'k'.repeat(48)
    const signed = { 'x-portal-key': key, authorization: `Bearer ${TOKEN}` }
    const dynamic = (ROUTES.partner ?? []).filter((route) => route.includes('[id]'))
    expect(dynamic.length).toBeGreaterThan(0)
    for (const route of dynamic) {
      const url = withId('partner', route)
      expect([route, url.includes('[id]')]).toEqual([route, false])
      const id = url.split('/')[2]
      // PAR-20-relation reads the request 1vest proposed (#253), not a holder; PAR-41, a fund;
      // PAR-53, the firm's statement; PAR-21-foyer, a household; PAR-71, a meeting pack, or a new
      // one's client or household.
      const read = route.startsWith('/rendez-vous/nouveau/client/')
        ? `holders/${url.split('/')[4]}`
        : route.startsWith('/rendez-vous/nouveau/foyer/')
          ? `households/${url.split('/')[4]}`
          : route.startsWith('/rendez-vous/')
            ? `meeting-packs/${id}`
            : route.startsWith('/cabinet/remuneration/')
              ? `firm/statements/${url.split('/')[3]}`
              : route.startsWith('/clients/relations/')
                ? `adviser-requests/${url.split('/')[3]}`
                : route.startsWith('/clients/foyers/')
                  ? `households/${url.split('/')[3]}`
                  : route.startsWith('/clients/')
                    ? `holders/${id}`
                    : route.startsWith('/fonds/')
                      ? `funds/${id}`
                      : `subscriptions/${id}`
      expect([route, answer('GET', `/v1/partner/${read}`, signed, key)?.status]).toEqual([
        route,
        200,
      ])
    }
    // Tracking audits the order waiting on its client (PAR-33 state 3, PAR-34's answer); the
    // journey's first steps audit a draft; the attestation, an order whose client asked a change
    // (D2 v116, PAR-32 state 5), its message the newest line of its timeline.
    const state = (route: string) => {
      const body = answer(
        'GET',
        `/v1/partner/subscriptions/${withId('partner', route).split('/')[2]}`,
        signed,
        key,
      )?.body
      return [body?.status, body?.ownerRole, body?.actions]
    }
    expect(state('/souscriptions/[id]').slice(0, 2)).toEqual([
      'info_requested',
      'request_addressee',
    ])
    for (const step of ['montant', 'envoi']) {
      expect([step, state(`/souscriptions/[id]/${step}`)[0]]).toEqual([step, 'draft'])
    }
    // It offers `attest`, or the page sends the audit elsewhere.
    const [status, , actions] = state('/souscriptions/[id]/attestation')
    expect([status, Array.isArray(actions) && actions.includes('attest')]).toEqual([
      'awaiting_adviser',
      true,
    ])
    // « Remplir pour le client » (#183): an advised order waiting for its client, the group not
    // accepted, or the page sends the audit back to the order.
    const fill = answer(
      'GET',
      `/v1/partner/subscriptions/${withId('partner', '/souscriptions/[id]/remplir').split('/')[2]}`,
      signed,
      key,
    )?.body as
      | { status?: string; channel?: string; declarationsAccepted?: { key: string }[] }
      | undefined
    expect([
      fill?.status,
      fill?.channel,
      (fill?.declarationsAccepted ?? []).some((d) => d.key === 'source_of_funds'),
    ]).toEqual(['awaiting_investor', 'advised', false])
    const attestation = withId('partner', '/souscriptions/[id]/attestation').split('/')[2]
    const lines = answer('GET', `/v1/partner/subscriptions/${attestation}/timeline`, signed, key)
      ?.body as { action: string; reason: string | null }[] | undefined
    const newest = lines?.at(-1)
    expect([newest?.action, Boolean(newest?.reason)]).toEqual(['subscription.ask_change', true])
  })

  it('audits every portal of the workspace', () => {
    const apps = readdirSync(`${root}/apps`).filter((app) => app !== 'core')
    expect([...PORTALS].sort()).toEqual(apps.sort())
  })

  it("checks axe's rules of WCAG 2.0, 2.1 and 2.2, levels A and AA", () => {
    expect(TAGS).toEqual(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
  })

  it('matches a page by every segment, with * for any one', () => {
    expect(matches('gallery/*/*/phone', 'gallery/dark/fr/phone')).toBe(true)
    expect(matches('gallery/*/*/phone', 'gallery/dark/fr/desktop')).toBe(false)
    expect(matches('gallery/', 'gallery/dark/fr/phone')).toBe(false)
    expect(matches('gallery/*', 'gallery/dark/fr/phone')).toBe(false)
    expect(matches(undefined, 'investor/home/light/phone')).toBe(false)
  })

  it('fails on a finding it does not know, and passes one it knows on the pages it names', () => {
    expect(judge(everywhere, [known()], today, ids).ok).toBe(true)
    const outside = judge(
      [...everywhere, finding('investor/home/light/phone')],
      [known()],
      today,
      ids,
    )
    expect([outside.ok, outside.unknown.length]).toEqual([false, 1])
    const page = 'gallery/dark/fr/phone'
    const otherRule = judge([...everywhere, finding(page, 'document-title')], [known()], today, ids)
    const otherTarget = judge(
      [...everywhere, finding(page, 'color-contrast', '.iv-b')],
      [known()],
      today,
      ids,
    )
    expect([otherRule.unknown.length, otherTarget.unknown.length]).toEqual([1, 1])
  })

  it('fails on a known entry past its date, without a real date, or dated too far ahead', () => {
    const expired = (expires: string) =>
      judge(everywhere, [known({ expires })], today, ids).expired.length
    expect([
      expired('2026-11-25'),
      expired('soon'),
      expired('2026-12-99'),
      expired('2026-11-31'),
      expired('9999-12-31'),
    ]).toEqual([1, 1, 1, 1, 1])
    expect([expired(today), expired('2026-12-27'), expired('2026-12-28')]).toEqual([0, 0, 1])
  })

  it('fails on a known entry that no longer occurs, or that is absent from a page it names', () => {
    const fixed = judge([], [known()], today, ids)
    expect([fixed.ok, fixed.stale.length]).toEqual([false, 1])
    const partly = judge(everywhere.slice(1), [known()], today, ids)
    expect([partly.ok, partly.stale.length]).toEqual([false, 1])
    const nowhere = judge(everywhere, [known(), known({ page: 'gallery/' })], today, ids)
    expect(nowhere.stale.length).toBe(1)
  })

  it('knows each violation with its issue, the pages it names and an expiry date', () => {
    const list = readJson<{ known: Known[] }>('tests/accessibility/known.json').known
    const bad = list.filter(
      (k) =>
        !Number.isInteger(k.issue) ||
        !/^\d{4}-\d{2}-\d{2}$/.test(k.expires) ||
        !k.rule ||
        !k.target ||
        typeof k.page !== 'string' ||
        !k.page,
    )
    expect(bad).toEqual([])
  })

  it('audits every route each portal serves', () => {
    const routes = (dir: string, base = ''): string[] =>
      readdirSync(dir).flatMap((name) => {
        const path = `${dir}/${name}`
        if (statSync(path).isDirectory()) {
          return routes(path, /^\(.*\)$/.test(name) ? base : `${base}/${name}`)
        }
        return name === 'page.tsx' ? [base || '/'] : []
      })
    for (const app of PORTALS as string[]) {
      expect([app, routes(`${root}/apps/${app}/src/app`).sort()]).toEqual([
        app,
        [...ROUTES[app]].sort(),
      ])
      // The signed-out pages are the `(public)` group's: audited with no session.
      const signedOut = routes(`${root}/apps/${app}/src/app/(public)`)
      expect([app, signedOut.sort()]).toEqual([
        app,
        (ROUTES[app] as string[]).filter((r) => SIGNED_OUT.includes(r)).sort(),
      ])
    }
  })

  it('refuses a page that is blank, failed, or not in the theme and language its id names', () => {
    const [galleryPage, portalPage] = [
      { id: 'gallery/dark/en/phone', gallery: { theme: 'dark', lang: 'en' } },
      { id: 'investor/home/contrast/phone', theme: 'contrast' },
    ]
    const gallery = { dataTheme: 'dark', lang: 'en', dark: false, contrast: false, content: 9 }
    const portal = { dataTheme: null, lang: 'fr', dark: false, contrast: true, content: 9 }
    expect([wrongState(galleryPage, gallery), wrongState(portalPage, portal)]).toEqual([null, null])
    const refused = [
      wrongState(galleryPage, { ...gallery, content: 0 }),
      wrongState(galleryPage, { ...gallery, dataTheme: 'light' }),
      wrongState(galleryPage, { ...gallery, lang: 'fr' }),
      wrongState(portalPage, { ...portal, contrast: false }),
      wrongState(portalPage, { ...portal, dark: true }),
      wrongState(portalPage, portal, ['TypeError']),
    ]
    expect(refused.filter((r) => typeof r !== 'string')).toEqual([])
  })

  it('runs last in the build group of the full level, with Chromium installed in CI for that group', () => {
    const config = readJson<{ full: { name: string; group?: string; run: string }[] }>(
      'verify.config.json',
    )
    const build = config.full.filter((step) => step.group === 'build')
    const last = build.at(-1)
    expect([last?.run, build.filter((step) => step.run.includes(' run build')).length]).toEqual([
      'node scripts/accessibility.mjs',
      4,
    ])
    const ci = readFileSync(`${root}/.github/workflows/ci.yml`, 'utf8')
    expect(
      ci.includes(
        "- if: matrix.group == 'build'\n        run: pnpm exec playwright install --with-deps chromium",
      ),
    ).toBe(true)
  })
})
