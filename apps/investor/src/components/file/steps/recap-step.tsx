import type { MessageKey } from '@1vest/i18n'
import { signingDevice } from '@1vest/portal/native/server'
import { AppOffer, offersOnRecap } from '@/components/app-offer'
import { confirmBlocks, confirmFile, requestFileCode } from '@/components/file/actions'
import { Recap } from '@/components/file/recap'
import { api } from '@/lib/core'
import { askChallenge } from '@/lib/face-id-actions'
import { confirmFileWithFaceId } from '@/lib/face-id-acts'
import { loadFileStep } from '@/lib/file-context'
import { baseOf, journeySteps, journeyTexts, nextOf, OFFLINE_STEP } from '@/lib/journey'
import { masked } from '@/lib/mask'
import { recapCards } from '@/lib/recap'
import { sayer } from '@/lib/text'

/**
 * INV-48 « Récapitulatif du dossier » (D1 v208 `RecapDossierSaisi`, `RecapDossierCode`; step 9
 * of the direct rail, 7 of the file on its own): the file's blocks as `core` reads them, with
 * what it finds missing, confirmed card by card, then the file confirmed with a code.
 */
export async function RecapStep({ id }: { id?: string }) {
  const x = await sayer()
  const { flow, holder, file, held } = await loadFileStep(id)
  // Face ID is offered only when `core` names a signing device for the caller (ADR face-id-proof).
  const [documents, phone] = await Promise.all([api.documents(holder), signingDevice()])
  const absent = (file as { absentBlocks?: string[] }).absentBlocks ?? []
  const cards = recapCards(file.blocks, absent, documents, x)
  const last = file.blocks
    .map((b) => b.createdAt)
    .sort()
    .at(-1)
  const say = (key: string) => x.say(`inv.recap.${key}` as MessageKey)
  // The file's sheet in the app (D1 v239 `MRecapDossierFaceId`, #455): who confirms, as the
  // identity block says.
  const identity = file.blocks.find((b) => b.kind === 'identity')?.data ?? {}
  const text = (v: unknown) => (typeof v === 'string' ? v : '')
  const g = identity.civility === 'Mme' ? 'f' : 'm'
  const email = text(file.blocks.find((b) => b.kind === 'contact')?.data.email)
  const holderName = [
    identity.civility ? x.say(g === 'f' ? 'inv.civility.Mme' : 'inv.civility.M') : '',
    text(identity.firstNames),
    text(identity.lastName).toUpperCase(),
  ]
    .filter(Boolean)
    .join(' ')
  const faceId = {
    challenge: askChallenge.bind(null, { purpose: 'file', investorFileId: file.id }),
    sign: confirmFileWithFaceId.bind(null, file.id),
    texts: {
      face: {
        faceid: x.say('inv.faceid.file.face'),
        android: x.say('inv.faceid.file.face.android'),
      },
      code: x.say('ui.signsheet.code'),
      holder: { label: x.say(`inv.faceid.file.holder.${g}`), value: holderName },
      blocks: {
        label: x.say('inv.faceid.file.blocks'),
        value: x.say('inv.faceid.file.blocks.value', { n: '{{n}}', total: '{{total}}' }),
      },
      blocksEarlier: x.say('inv.faceid.file.blocks.earlier', { n: '{{n}}', total: '{{total}}' }),
      saving: x.say('inv.faceid.file.saving'),
      // D1 v254: the address the code goes to, masked; without one, the line alone.
      sending: email
        ? x.say('inv.faceid.code.sending.to', { to: masked(email) })
        : x.say('inv.faceid.code.sending'),
      codeFailed: x.say('inv.faceid.code.failed'),
      all: {
        many: x.say('inv.faceid.file.all', { count: '{{count}}' }),
        one: x.say('inv.faceid.file.all.one'),
      },
      numbers: Object.fromEntries(
        [2, 3, 4, 5, 6, 7, 8, 9].map((n) => [n, x.say(`inv.faceid.n.${n}` as MessageKey)]),
      ),
      declaration: {
        label: x.say('inv.faceid.file.declaration'),
        value: x.say('inv.faceid.file.declaration.value'),
      },
      note: x.say('inv.faceid.file.note'),
      failed: {
        faceid: x.say(`inv.faceid.failed.${g}`),
        android: x.say('inv.faceid.failed.android'),
      },
      doneTitle: x.say('inv.faceid.file.done.title'),
      done: {
        faceid: x.say('inv.faceid.file.done', { date: '{{date}}', time: '{{time}}' }),
        android: x.say('inv.faceid.file.done.android', { date: '{{date}}', time: '{{time}}' }),
      },
      continue: x.say('inv.faceid.continue'),
    },
  }
  return (
    <Recap
      steps={journeySteps(id ?? '', 'recapitulatif', x, flow)}
      cards={cards}
      confirmBlocks={confirmBlocks}
      requestCode={requestFileCode.bind(null, file.id)}
      confirmFile={confirmFile.bind(null, file.id)}
      base={baseOf(id ?? '', flow)}
      done={
        flow === 'dossier'
          ? '/?dossier=envoye'
          : // An order `core` holds with the team: the file sent, the rest offline (D1 v215).
            held
            ? `${baseOf(id ?? '', flow)}/${OFFLINE_STEP}`
            : nextOf(id ?? '', 'recapitulatif', flow)
      }
      savedAt={last}
      // A file sent without an order is followed on the phone (PRD 1.13).
      appCard={offersOnRecap(flow) ? <AppOffer x={x} /> : undefined}
      faceId={phone ? faceId : undefined}
      texts={{
        title: say('title'),
        lead: say('lead'),
        blocks: say('blocks'),
        state: {
          done: say('state.done'),
          confirm: say('state.confirm'),
          complete: say('state.complete'),
        },
        confirm: say('confirm'),
        privacyTitle: say('privacy.title'),
        privacy: say('privacy'),
        privacyMore: say('privacy.more'),
        commitTitle: say('commit.title'),
        commit: say('commit'),
        certify: say('certify'),
        certifyHelp: say('certify.help'),
        codeNote: say('code.note'),
        ask: say('code.ask'),
        codeLabel: say('code.label'),
        sent: say('code.sent'),
        resend: say('code.resend'),
        send: say('code.send'),
        wrong: { one: say('code.wrong.one'), other: say('code.wrong.other') },
        attempts: { title: say('code.attempts.title'), body: say('code.attempts') },
        expired: { title: say('code.expired.title'), body: say('code.expired') },
        failed: say('failed'),
      }}
      journey={journeyTexts(x, flow)}
      locale={x.l}
    />
  )
}
