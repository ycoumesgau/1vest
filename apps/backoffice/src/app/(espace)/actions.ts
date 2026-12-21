'use server'

import { PATHS } from '@1vest/portal/server'
import { revalidatePath } from 'next/cache'
import { cookies } from 'next/headers'
import { redirect } from 'next/navigation'
import { outcome, takenFirst, withParam } from '../../lib/answers'
import { commentOf } from '../../lib/checks'
import { pieceKindOf } from '../../lib/compose'
import { decideDraft } from '../../lib/copilot'
import { bo, type ResetPreview, subscriptionOf, write } from '../../lib/core'
import { cancelAgain, cancelBody, takeOverAgain, takeOverBody } from '../../lib/offpath'
import { paperBody, paperRefusal } from '../../lib/paper'
import { ownPath } from '../../lib/paths'
import { pieceLinks, requirementBody } from '../../lib/requests'
import { transferOfForm } from '../../lib/transfer'

/**
 * The back office's writes (issue #138): each is a form posted to the portal's server, which
 * calls `core` with the caller's session and comes back to the page with what happened
 * (`?fait=` or `?erreur=`). `core` decides every right and every rule; the portal only says
 * its answer. A write `core` does not serve yet answers 404: the page says it is not available.
 */
const text = (form: FormData, name: string) => {
  const value = form.get(name)
  return typeof value === 'string' ? value.trim() : ''
}

async function done(
  answer: { status: number; body: Parameters<typeof outcome>[1] },
  back: string,
  ok: string | null,
  success?: string,
) {
  const error = outcome(answer.status, answer.body)
  if (answer.status === 401) redirect(PATHS.signIn)
  revalidatePath('/', 'layout')
  if (error) redirect(withParam(back, 'erreur', error))
  redirect(ok ? withParam(success ?? back, 'fait', ok) : (success ?? back))
}

/**
 * A request sent from BO-24 while the copilot's draft was still offered (neither taken up nor
 * dismissed, BO-46): the person wrote her own message, so the draft is dismissed, and logged.
 * Already decided, `core` refuses it (409) and nothing changes.
 */
async function settleDraft(status: number, draft: string) {
  if (status >= 300 || !draft) return
  await decideDraft(draft, 'dismiss').catch(() => 'failed')
}

// ---------- Tasks (BO-10, BO-40) ----------

export async function takeTask(form: FormData) {
  const back = ownPath(text(form, 'back'))
  const answer = await write(`tasks/${encodeURIComponent(text(form, 'task'))}/take`)
  await done(answer, back, 'task.taken')
}

/**
 * « Ouvrir » a task nobody holds: it is given to the caller, then opened (BO-10). A colleague who
 * took it first does not stop the task from opening, with a word that it is theirs; any other
 * refusal is said on the queue, and the task is not opened.
 */
export async function openTask(form: FormData) {
  const to = ownPath(text(form, 'to'))
  const back = ownPath(text(form, 'back'))
  const answer = await write(`tasks/${encodeURIComponent(text(form, 'task'))}/take`)
  if (answer.status < 300 || takenFirst(answer)) {
    revalidatePath('/', 'layout')
    // A colleague's task opens with a word that it stays theirs.
    redirect(answer.status < 300 ? to : withParam(to, 'erreur', 'conflict.wrong_status.assigned'))
  }
  await done(answer, back, 'task.taken')
}

export async function reassignTask(form: FormData) {
  const back = ownPath(text(form, 'back'))
  const answer = await write(`tasks/${encodeURIComponent(text(form, 'task'))}/assign`, {
    userId: text(form, 'assignee'),
  })
  await done(answer, back, 'task.reassigned')
}

// ---------- A subscription (BO-21, BO-24) ----------

export async function subscriptionAction(form: FormData) {
  const id = text(form, 'subscription')
  const action = text(form, 'action')
  const back = ownPath(text(form, 'back'), `/souscriptions/${id}`)
  const body: Record<string, unknown> = {}
  for (const name of ['reason', 'sharedReason', 'subject', 'message', 'dueOn', 'addressee']) {
    const value = text(form, name)
    if (value) body[name] = value
  }
  const answer = await write(
    `subscriptions/${encodeURIComponent(id)}/actions/${encodeURIComponent(action)}`,
    body,
  )
  if (action === 'request_info') await settleDraft(answer.status, text(form, 'draft'))
  const success = action === 'request_info' ? `/souscriptions/${id}?onglet=demandes` : undefined
  await done(answer, back, `subscription.${action}`, success)
}

/**
 * « Enregistrer une signature papier » (D3 v107 `BO-21-papier-enregistrer`): the scans and the day
 * of receipt are the filing `core` serves as waiting, read again here, never the page's; the
 * dialog adds the day of signature read on the form, and the reason. A filing that no longer
 * waits, or another than the one the dialog showed, records nothing.
 */
export async function recordPaperSignature(form: FormData) {
  const id = text(form, 'subscription')
  const back = ownPath(text(form, 'back'), `/souscriptions/${id}`)
  const posted = {
    form: text(form, 'form'),
    signedOn: text(form, 'signedOn'),
    reason: text(form, 'reason'),
  }
  // A refusal reopens the dialog with what was typed (D3 v98's precedent, BO-25 « Clore »).
  const again = (error: string) => {
    let path = withParam(back, 'signer', '1')
    if (posted.signedOn) path = withParam(path, 'signe', posted.signedOn)
    path = withParam(path, 'motif', posted.reason)
    redirect(withParam(path, 'erreur', error))
  }
  const sub = await subscriptionOf(id)
  const read = paperBody(sub?.paperSignature, posted)
  // The file refused while the dialog was open: `core` holds the form and reads none waiting,
  // and would refuse it as `file_rejected` (D3 v211 `BO-21-papier-dossier-refuse-enregistrer`).
  if ('error' in read) return again(paperRefusal(read.error, sub?.fileGate))
  const answer = await write(
    `subscriptions/${encodeURIComponent(id)}/actions/record_offline_signature`,
    read.body,
  )
  if (answer.status === 401) redirect(PATHS.signIn)
  const error = outcome(answer.status, answer.body)
  if (error) return again(error)
  revalidatePath('/', 'layout')
  redirect(withParam(back, 'fait', 'subscription.record_offline_signature'))
}

/**
 * « Reprendre la main » (D3 v111 `BO-21-reprise`, `BO-21-reprise-personne`): send the order back
 * to a step, force it on to one, or change whom it waits on, with the reason, through `core`'s
 * `take_over`, which holds the three locks. A form that misses something, or a refusal, reopens
 * the dialog with what was typed and says why.
 */
export async function takeOverAction(form: FormData) {
  const id = text(form, 'subscription')
  const back = ownPath(text(form, 'back'), `/souscriptions/${id}`)
  const posted = {
    mode: text(form, 'mode'),
    step: text(form, 'step'),
    person: text(form, 'person'),
    reason: text(form, 'reason'),
  }
  const again = (error: string) => redirect(takeOverAgain(back, posted, error))
  const read = takeOverBody(posted)
  if ('error' in read) return again(read.error)
  const answer = await write(`subscriptions/${encodeURIComponent(id)}/actions/take_over`, read.body)
  if (answer.status === 401) redirect(PATHS.signIn)
  const error = outcome(answer.status, answer.body)
  if (error) return again(error)
  revalidatePath('/', 'layout')
  redirect(withParam(back, 'fait', 'subscription.take_over'))
}

/**
 * « Annuler la souscription » (D3 v114 `BO-21-annuler`): the internal reason and the one shown to
 * the client. A refusal reopens the dialog with both reasons typed and says why.
 */
export async function cancelAction(form: FormData) {
  const id = text(form, 'subscription')
  const back = ownPath(text(form, 'back'), `/souscriptions/${id}`)
  const posted = { reason: text(form, 'reason'), sharedReason: text(form, 'sharedReason') }
  const again = (error: string) => redirect(cancelAgain(back, posted, error))
  const read = cancelBody(posted)
  if ('error' in read) return again(read.error)
  const answer = await write(`subscriptions/${encodeURIComponent(id)}/actions/cancel`, read.body)
  if (answer.status === 401) redirect(PATHS.signIn)
  const error = outcome(answer.status, answer.body)
  // A funded order cancels only while an ELTIF's withdrawal period runs (6.1).
  if (error)
    return again(error === 'conflict.wrong_status.funded' ? 'conflict.cancel.funded' : error)
  revalidatePath('/', 'layout')
  // Her adviser reads the reason too on an advised order (the form says which).
  redirect(
    withParam(
      back,
      'fait',
      text(form, 'advised') ? 'subscription.cancel.adviser' : 'subscription.cancel',
    ),
  )
}

/** « Vu » on a line to look at, with its comment (BO-21). */
export async function seeCheck(form: FormData) {
  const id = text(form, 'subscription')
  const back = ownPath(text(form, 'back'), `/souscriptions/${id}`)
  const answer = await write(
    `subscriptions/${encodeURIComponent(id)}/checks/${encodeURIComponent(text(form, 'line'))}/seen`,
    { comment: commentOf(text(form, 'comment')) },
  )
  await done(answer, back, 'check.seen')
}

// ---------- Compliance (BO-41, BO-43, BO-24 from the file) ----------

export async function fileAction(form: FormData) {
  const id = text(form, 'file')
  const action = text(form, 'action')
  const back = ownPath(text(form, 'back'), `/conformite/dossiers/${id}`)
  const body: Record<string, unknown> = {}
  for (const name of [
    'reason',
    'sharedReason',
    'subject',
    'message',
    'addressee',
    'vigilanceLevel',
    'kind',
    // BO-42 « 3. Registres »: a request from a point, « Clore le point ».
    'registerGapId',
    // A report of the register's « Demander une pièce » (D3 v219).
    'registryReportId',
    'gapId',
    'outcome',
    'dueOn',
  ]) {
    const value = text(form, name)
    if (value) body[name] = value
  }
  // BO-24 (#969): a piece chosen as the subject is the item asked, which `core` opens; a report
  // on a person's card names its own (her identity document, D3 v221 state 4).
  if (action === 'request_info' && !body.registerGapId) {
    const kind = body.registryReportId
      ? text(form, 'requirementKind') === 'people_identity_documents'
        ? 'people_identity_documents'
        : pieceKindOf(text(form, 'subject'), text(form, 'pieces'))
      : pieceKindOf(text(form, 'subject'), text(form, 'pieces'))
    if (kind) body.requirementKind = kind
  }
  // « Valider le bloc » names the version compliance read (BO-41 on an update, D3 v172).
  const version = Number(text(form, 'version'))
  if (Number.isInteger(version) && version > 0) body.version = version
  const answer = await write(
    `files/${encodeURIComponent(id)}/actions/${encodeURIComponent(action)}`,
    body,
  )
  if (action === 'request_info') await settleDraft(answer.status, text(form, 'draft'))
  // A request from a registers point goes back to its point (D3 v187: « avec un lien retour »).
  // On a person's card, BO-42 says it in a toast, no banner (D3 v225 8).
  if (action === 'request_info' && body.registryReportId && text(form, 'personReport') === '1')
    await done(
      answer,
      back,
      null,
      `/conformite/entites/${encodeURIComponent(id)}?toast=asked&signalement=${encodeURIComponent(String(body.registryReportId))}`,
    )
  const success =
    action === 'request_info'
      ? body.registerGapId || body.registryReportId
        ? `/conformite/entites/${encodeURIComponent(id)}`
        : `/conformite/dossiers/${encodeURIComponent(id)}?onglet=decision`
      : undefined
  await done(answer, back, `file.${action}`, success)
}

/**
 * « Enregistrer la décision » (BO-41): « Valider » writes at once; « Demander un élément » opens
 * the composer (BO-24); « Refuser » opens the refusal dialog, which asks for both reasons.
 */
export async function fileDecision(form: FormData) {
  const id = text(form, 'file')
  const base = `/conformite/dossiers/${encodeURIComponent(id)}`
  const back = ownPath(text(form, 'back'), `${base}?onglet=decision`)
  const decision = text(form, 'decision')
  if (decision === 'request') redirect(`${base}/demande`)
  if (decision === 'reject') redirect(withParam(back, 'refuser', '1'))
  // « Escalader » (BO-41, D3 v185): recorded; the decision stays open.
  if (decision === 'escalate') {
    const answer = await write(`files/${encodeURIComponent(id)}/actions/escalate`, {})
    await done(answer, back, 'file.escalate')
  }
  if (decision !== 'approve') redirect(withParam(back, 'erreur', 'invalid.decision'))
  // The level kept and its reason, required by `core` when it differs from the grid's.
  const level = text(form, 'level')
  const answer = await write(`files/${encodeURIComponent(id)}/actions/approve`, {
    level: level || undefined,
    reason: text(form, 'reason') || undefined,
  })
  // Refused, the page comes back with the level chosen (D3 v187 state 4, « votre choix est
  // gardé »); « Valider » is the choice the form opens on.
  await done(answer, level ? withParam(back, 'niveau', level) : back, 'file.approve', back)
}

export async function requirementAction(form: FormData) {
  const back = ownPath(text(form, 'back'))
  const action = text(form, 'action')
  const answer = await write(
    `requirements/${encodeURIComponent(text(form, 'requirement'))}/actions/${encodeURIComponent(action)}`,
    requirementBody(action, text(form, 'code'), text(form, 'reason')),
  )
  // Accepted, BO-41 moves on to the next piece still to decide; refused, it stays on this one.
  // A panel that stays open on its error closes on success (`after`, #1000).
  const next = text(form, 'next')
  const after = text(form, 'after')
  const success =
    action === 'accept' && next ? ownPath(next, back) : after ? ownPath(after, back) : undefined
  // A waiver the team asked, given or refused, says so (D3 v210 6).
  const told = text(form, 'told')
  await done(
    answer,
    back,
    REQUIREMENT_TOLD.includes(told) ? `requirement.${told}` : `requirement.${action}`,
    success,
  )
}

const REQUIREMENT_TOLD = ['waiver_given', 'waiver_refused']

/**
 * « Accepter » on a piece sent with a request's message (BO-21 « Demandes », D3 v121): its item is
 * accepted, and the tab shows the verdict. Where it leads is built here from the ids alone.
 */
export async function acceptPiece(subscription: unknown, requirement: unknown) {
  if (typeof subscription !== 'string' || typeof requirement !== 'string') return
  const answer = await write(`requirements/${encodeURIComponent(requirement)}/actions/accept`, {})
  await done(answer, pieceLinks(subscription, requirement).back, 'requirement.accept')
}

export async function hitAction(form: FormData) {
  const back = ownPath(text(form, 'back'))
  const action = text(form, 'action')
  const answer = await write(
    `screening-hits/${encodeURIComponent(text(form, 'hit'))}/actions/${encodeURIComponent(action)}`,
    { reason: text(form, 'reason') },
  )
  await done(answer, back, `hit.${action}`)
}

// ---------- Payments and centralisation (BO-80, BO-81) ----------

/** « Simuler un prélèvement » (BO-80): the bank's answer to a debit, of three cases. */
export async function simulateDebit(form: FormData) {
  const id = text(form, 'subscription')
  const back = ownPath(text(form, 'back'), '/operations')
  const scenario = text(form, 'scenario')
  if (!id || !['debit_collected', 'debit_cleared', 'debit_rejected'].includes(scenario))
    redirect(withParam(back, 'erreur', 'invalid.scenario'))
  const answer = await write(`subscriptions/${encodeURIComponent(id)}/payment/simulate`, {
    scenario,
  })
  await done(answer, back, `payment.${scenario}`, `/operations?ordre=${encodeURIComponent(id)}`)
}

/**
 * « Simuler un virement reçu » (BO-80): the transfer as it arrives (`lib/transfer.ts`); `core`
 * matches it by its own rules, and the order's panel says what it did.
 */
export async function simulateTransfer(form: FormData) {
  const id = text(form, 'subscription')
  const back = ownPath(text(form, 'back'), '/operations')
  if (!id) redirect(withParam(back, 'erreur', 'invalid.subscription'))
  // Opened from an order (D3 v214), what the dialog proposed and was left as is: not typed.
  const transfer = transferOfForm((name) => text(form, name))
  if (transfer === 'invalid') redirect(withParam(back, 'erreur', 'invalid.amount'))
  const answer = await write(
    `subscriptions/${encodeURIComponent(id)}/payment/simulate`,
    transfer.body,
  )
  await done(answer, back, 'payment.transfer', `/operations?ordre=${encodeURIComponent(id)}`)
}

export async function paymentDecision(form: FormData) {
  const back = ownPath(text(form, 'back'))
  // BO-80 (D3 v205): compliance accepts another payer with a document of the holder, or refuses
  // it; the middle office sends a transfer back.
  const asked = text(form, 'decision')
  const decision =
    asked === 'reject' ? 'reject' : asked === 'refuse_payer' ? 'refuse-payer' : 'match'
  const documentId = text(form, 'documentId')
  const answer = await write(`payments/${encodeURIComponent(text(form, 'payment'))}/${decision}`, {
    reason: text(form, 'reason'),
    ...(decision === 'match' && documentId ? { documentId } : {}),
  })
  await done(answer, back, `payment.${decision === 'refuse-payer' ? 'refuse_payer' : decision}`)
}

export async function refundSurplus(form: FormData) {
  const id = text(form, 'subscription')
  const back = ownPath(text(form, 'back'), `/operations?ordre=${encodeURIComponent(id)}`)
  const answer = await write(`subscriptions/${encodeURIComponent(id)}/payments/refund`, {
    reason: text(form, 'reason'),
  })
  await done(answer, back, 'payment.refund')
}

export async function centralise(form: FormData) {
  const back = ownPath(text(form, 'back'), '/operations/centralisation')
  const answer = await write('centralisations', {
    shareClassId: text(form, 'shareClass'),
    cutOffDate: text(form, 'cutOff'),
  })
  await done(answer, back, 'centralisation.run')
}

// ---------- Demonstration (BO-94) ----------

/**
 * The presenter's code (DL-15, D0 v120 `PresenterCode`), kept between its check and the
 * confirmation in a cookie of this host only, HttpOnly, for ten minutes: the announcement sends
 * it again, and `core` checks it again. Never in an address. The full reset only (D3 v233).
 */
const PRESENTER_COOKIE = 'bo_presenter'
/** The reset this administrator announced, `{id}.{token}`: its « Annuler » and its run. */
const RESET_COOKIE = 'bo_demo_reset'
const DEMO_PAGE = '/administration/demonstration'
const RESETS = ['demo', 'full', 'retail_to_check', 'retail_funded', 'institutional_in_progress']

/** « Vérifier le code » before « Tout remettre à zéro »: `core` checks it, then the confirmation. */
export async function demoPresenter(form: FormData) {
  const back = `${DEMO_PAGE}?confirmer=full`
  const code = text(form, 'code')
  const answer = await write('demo/presenter', { code })
  if (answer.status === 401) redirect(PATHS.signIn)
  if (answer.status === 200) {
    ;(await cookies()).set(PRESENTER_COOKIE, code, {
      httpOnly: true,
      secure: true,
      sameSite: 'strict',
      path: DEMO_PAGE,
      maxAge: 600,
    })
    redirect(`${back}&etape=confirmer`)
  }
  await refusedCode(answer)
  await done(answer, DEMO_PAGE, 'demo.reset')
}

/** The code checked a moment ago, used once: a refusal comes back to the code's dialog. */
async function presenterCode() {
  const jar = await cookies()
  const code = jar.get(PRESENTER_COOKIE)?.value ?? ''
  jar.delete({ name: PRESENTER_COOKIE, path: DEMO_PAGE })
  return code
}

async function refusedCode(answer: { status: number; body: { fields?: Record<string, string> } }) {
  const back = `${DEMO_PAGE}?confirmer=full`
  if (answer.status === 429) redirect(`${back}&code=bloque`)
  const field = answer.body.fields?.code
  if (field === 'wrong')
    redirect(`${back}&code=faux&reste=${Number(answer.body.fields?.left) || 0}`)
  if (field === 'not_set') redirect(`${back}&code=absent`)
}

/** What a reset erases and keeps, and the people active (D3 v233): null when unread. */
export async function demoResetPreview(gesture: string): Promise<ResetPreview | null> {
  if (!RESETS.includes(gesture)) return null
  const answer = await bo.resetPreview(gesture)
  return answer
}

/**
 * « Remettre à zéro », « Tout remettre à zéro », « Rétablir ce point », confirmed: the reset is
 * announced and runs in ten seconds. `pending` while another one is; the full reset's code
 * refused goes back to its dialog.
 */
export async function demoResetAnnounce(
  gesture: string,
): Promise<{ runAt: string; now: string } | { error: 'pending' | 'failed' }> {
  if (!RESETS.includes(gesture)) return { error: 'failed' }
  const code = gesture === 'full' ? await presenterCode() : undefined
  if (gesture === 'full' && !code) redirect(`${DEMO_PAGE}?confirmer=full&code=perdu`)
  const answer = await write<{ id?: string; token?: string; runAt?: string }>('demo/resets', {
    gesture,
    ...(code ? { code } : {}),
  })
  if (answer.status === 401) redirect(PATHS.signIn)
  if (answer.status === 201 && answer.body.id && answer.body.token && answer.body.runAt) {
    ;(await cookies()).set(RESET_COOKIE, `${answer.body.id}.${answer.body.token}`, {
      httpOnly: true,
      secure: true,
      sameSite: 'strict',
      path: DEMO_PAGE,
      maxAge: 120,
    })
    return { runAt: answer.body.runAt, now: new Date().toISOString() }
  }
  if (answer.status === 409) return { error: 'pending' }
  if (gesture === 'full') await refusedCode(answer)
  return { error: 'failed' }
}

async function heldReset() {
  const jar = await cookies()
  const [id, token] = (jar.get(RESET_COOKIE)?.value ?? '').split('.')
  return id && token ? { id, token } : null
}

/** « Annuler », during the ten seconds: nothing is erased. */
export async function demoResetCancel(): Promise<void> {
  const held = await heldReset()
  ;(await cookies()).delete({ name: RESET_COOKIE, path: DEMO_PAGE })
  if (!held) return
  await write(`demo/resets/${encodeURIComponent(held.id)}`, {
    action: 'cancel',
    token: held.token,
  })
}

/**
 * The ten seconds ended: the reset runs. Done, the demo profiles' sessions have ended, this one
 * too: the sign-in page says which reset it was. `too_early` asks again a moment later.
 */
export async function demoResetRun(): Promise<{ error: 'too_early' | 'failed' }> {
  const held = await heldReset()
  if (!held) return { error: 'failed' }
  const answer = await write<{ gesture?: string }>(`demo/resets/${encodeURIComponent(held.id)}`, {
    action: 'run',
    token: held.token,
  })
  if (answer.status === 400 && answer.body.fields?.reset === 'too_early')
    return { error: 'too_early' }
  ;(await cookies()).delete({ name: RESET_COOKIE, path: DEMO_PAGE })
  if (answer.status >= 200 && answer.status < 300) {
    revalidatePath('/', 'layout')
    const gesture = answer.body.gesture ?? 'demo'
    redirect(
      gesture === 'demo' || gesture === 'full'
        ? `${PATHS.signIn}?remise=${gesture}`
        : `${PATHS.signIn}?reprise=${encodeURIComponent(gesture)}`,
    )
  }
  return { error: 'failed' }
}
