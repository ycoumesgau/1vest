import { authConfig, database, invitationConfig } from '../../../../../../../api/context'
import {
  answer,
  documentStorage,
  later,
  paperEngine,
  route,
  shown,
  str,
} from '../../../../../../../api/domain'
import { notFound } from '../../../../../../../api/handler'
import { forHolderOf } from '../../../../../../../api/subjects'
import { redactFile } from '../../../../../../../domain/access/authorize'
import {
  refuseBankAccount,
  validateBankAccount,
} from '../../../../../../../domain/files/account-review'
import { validateBlock } from '../../../../../../../domain/files/block-validation'
import { cancelUpdate, discardBlock } from '../../../../../../../domain/files/cancel-update'
import {
  confirmRegulatedStatus,
  retainCategory,
  setAsideRegulatedStatus,
} from '../../../../../../../domain/files/category'
import { confirmFile } from '../../../../../../../domain/files/confirmation'
import { screeningProvider } from '../../../../../../../domain/files/live-screening'
import {
  acceptLink,
  acceptReportedLink,
  addLink,
  addOtherMeansControl,
  cancelBeneficialOwner,
  cancelEntityStatus,
  confirmBeneficialOwner,
  confirmEntityStatus,
  correctLink,
  correctReportedLink,
  notRetainEntityStatus,
  refuseLink,
  refuseReportedLink,
  removeLink,
  removeReportedLink,
  setAsideBeneficialOwner,
  setAsideLink,
  validateDiscarded,
  validateLink,
} from '../../../../../../../domain/files/ownership'
import { readFilePieces } from '../../../../../../../domain/files/piece-reading'
import {
  acceptPower,
  cancelPowerDecision,
  refusePower,
} from '../../../../../../../domain/files/powers'
import { closeRegisterGap } from '../../../../../../../domain/files/registers'
import {
  confirmUnchanged,
  decideRestriction,
  openUpdateFor,
  renewIdentity,
} from '../../../../../../../domain/files/reviews'
import { sendToHolder } from '../../../../../../../domain/files/sending'
import {
  approveFile,
  escalateFile,
  type InvestorFile,
  rejectFile,
  requestFileInfo,
  startReview,
  submitFile,
} from '../../../../../../../domain/files/service'
import { declareChange } from '../../../../../../../domain/files/update'
import { correctPersonReport } from '../../../../../../../domain/institutional/person-reports'
import {
  correctRegistryReport,
  retainRegistry,
} from '../../../../../../../domain/institutional/registry-reports'
import type { Outcome } from '../../../../../../../domain/outcome'
import { shownSavedBlock } from '../../../../../../../domain/reads'
import type { Writer } from '../../../../../../../domain/write'

export const dynamic = 'force-dynamic'
// The readings of a file's pieces at its sending run after the answer (#711).
export const maxDuration = 300

/**
 * BO-41 (#711): a file sent, its pieces filed from its journey are read after the answer, under
 * the share of whoever sent it.
 */
function readSent(outcome: Outcome<InvestorFile>, w: Writer) {
  const storage = documentStorage()
  if (!outcome.ok || !storage) return outcome
  const fileId = outcome.value.id
  later(() => readFilePieces(database(), { ...w, now: new Date() }, storage, paperEngine(), fileId))
  return outcome
}

/** The file's changes of status (foundations 6.3). */
export const POST = route(
  async ({ body, params, rights, writer }) => {
    const id = params.id as string
    const db = database()
    const file = (outcome: Outcome<InvestorFile>) =>
      answer(shown(outcome, (value) => redactFile(rights, value)))
    switch (params.action) {
      case 'submit': {
        const w = writer(await forHolderOf('investor_file', id))
        return file(readSent(await submitFile(db, w, id, screeningProvider(db, rights.userId)), w))
      }
      // INV-48: the code (`…/confirmation-code`) confirms the file, which submits it.
      case 'confirm': {
        const method = str(body, 'method')
        const w = writer()
        return file(
          readSent(
            await confirmFile(
              db,
              w,
              id,
              {
                method: method === 'face_id' ? 'face_id' : 'email_code',
                code: body.code,
                deviceId: str(body, 'deviceId'),
                challenge: body.challenge,
                proof: body.proof,
              },
              authConfig().secret,
              screeningProvider(db, rights.userId),
            ),
            w,
          ),
        )
      }
      // PAR-24, rule 4: « Envoyer au client », with the meeting's statement and the note.
      case 'send_to_holder':
        return file(
          await sendToHolder(
            db,
            writer(),
            id,
            {
              metInPersonOn: body.metInPersonOn,
              note: body.note,
              message: body.message,
              locale: body.locale,
              block: body.block,
            },
            invitationConfig(),
          ),
        )
      // D3 v119 BO-41-compte: the middle office validates or refuses an account changed on an
      // approved file; the refusal answers the former account restored and the orders turned.
      case 'validate_bank_account':
        return answer(await validateBankAccount(db, writer(), id, { version: body.version }))
      case 'refuse_bank_account':
        return answer(
          await refuseBankAccount(db, writer(), id, {
            version: body.version,
            reason: body.reason,
            sharedReason: body.sharedReason,
          }),
        )
      // S-E, step 1 (INV-100, INV-106): the holder declares a new country, or a new address.
      case 'declare_change':
        return file(
          await declareChange(db, writer(), id, {
            change: body.change,
            residenceCountry: body.residenceCountry,
          }),
        )
      case 'confirm_unchanged':
        return file(await confirmUnchanged(db, writer(), id))
      // D1 v228 `MiseAJourRevue`: the holder opens her update for an identity document that ends.
      case 'renew_identity':
        return file(await renewIdentity(db, writer(), id))
      // INV-101 « Modifier » on an approved file (#920 lot 5): the update opened for that block.
      case 'open_update':
        return file(await openUpdateFor(db, writer(), id, { block: body.block }))
      // INV-106 « Annuler la modification » (#974, D1 suite v16 `MiseAJourOuverte`): the update she
      // opened is closed, what changed in it discarded, nothing sent.
      case 'cancel_update':
        return file(await cancelUpdate(db, writer(), id))
      // INV-106 « Annuler mes changements », the review date come during it: the block she opened
      // it for goes back to its former version.
      case 'discard_block':
        return answer(await discardBlock(db, writer(), id, { kind: body.kind }))
      case 'restrict':
      case 'lift_restriction':
        return file(
          await decideRestriction(
            db,
            writer(),
            id,
            params.action === 'restrict' ? 'restrict' : 'lift',
            str(body, 'reason') ?? '',
          ),
        )
      // D3 v172 BO-41-mise-a-jour: compliance validates a changed block of an update.
      case 'validate_block': {
        // Answered as the read shows it: the contact block masked for staff.
        const validated = await validateBlock(db, writer(), id, {
          kind: body.kind,
          version: body.version,
        })
        return answer(
          validated.ok
            ? {
                ...validated,
                value: await shownSavedBlock(db, rights, validated.value, process.env.DEMO_MAILBOX),
              }
            : validated,
        )
      }
      case 'start_review':
        return file(await startReview(db, writer(), id))
      case 'approve':
        return file(await approveFile(db, writer(), id, { level: body.level, reason: body.reason }))
      // BO-41 « Escalader »: recorded, staff only; the decision stays open.
      case 'escalate':
        return file(await escalateFile(db, writer(), id))
      case 'request_info': {
        const addressee = str(body, 'addressee')
        return file(
          await requestFileInfo(db, writer(), id, {
            subject: str(body, 'subject') ?? '',
            addressee:
              addressee === 'adviser'
                ? 'adviser'
                : addressee === 'investor'
                  ? 'investor'
                  : undefined,
            addresseeUserId: str(body, 'addresseeUserId'),
            message: str(body, 'message'),
            registerGapId: str(body, 'registerGapId'),
            registryReportId: str(body, 'registryReportId') || undefined,
            dueOn: str(body, 'dueOn') || undefined,
            requirementKind: str(body, 'requirementKind') || undefined,
            requirementId: str(body, 'requirementId') || undefined,
          }),
        )
      }
      // BO-42 « 3. Registres », a report of the register (D3 v219): « Corriger à la main », « Le
      // registre fait foi ».
      case 'correct_registry_report':
        return answer(
          await correctRegistryReport(db, writer(), id, {
            reportId: body.reportId,
            corrections: body.corrections,
          }),
        )
      // #1095 (D3 v221 state 3): « Corriger à la main » on a person's card, one field on a piece.
      case 'correct_person_report':
        return answer(
          await correctPersonReport(db, writer(), id, {
            reportId: body.reportId,
            field: body.field,
            value: body.value,
            documentId: body.documentId,
          }),
        )
      case 'retain_registry':
        return answer(
          await retainRegistry(db, writer(), id, { reportId: body.reportId, answer: body.answer }),
        )
      // BO-42 « Clore le point » of « 3. Registres »: an outcome and a reason, both required.
      case 'close_register_gap':
        return answer(
          await closeRegisterGap(db, writer(), id, {
            gapId: body.gapId,
            outcome: body.outcome,
            reason: body.reason,
          }),
        )
      // BO-42 « 5. Catégorie d'investisseur » (#889): compliance's three decisions.
      case 'retain_category':
        return answer(
          await retainCategory(db, writer(), id, { value: body.value, reason: body.reason }),
        )
      case 'confirm_regulated_status':
        return answer(await confirmRegulatedStatus(db, writer(), id, { reason: body.reason }))
      case 'set_aside_regulated_status':
        return answer(await setAsideRegulatedStatus(db, writer(), id, { reason: body.reason }))
      // BO-42 « 4. Pouvoirs » (#889 point 3): accepted, the link validated; refused, rejected.
      case 'accept_power':
        return answer(
          await acceptPower(db, writer(), id, { linkId: body.linkId, documentId: body.documentId }),
        )
      case 'cancel_power_decision':
        return answer(await cancelPowerDecision(db, writer(), id, { linkId: body.linkId }))
      case 'refuse_power':
        return answer(
          await refusePower(db, writer(), id, { linkId: body.linkId, reason: body.reason }),
        )
      // BO-42 « 1. Détention et contrôle » and « 2. Bénéficiaires effectifs » (#889).
      case 'validate_link':
        return answer(await validateLink(db, writer(), id, { linkId: body.linkId }))
      case 'correct_link':
        return answer(
          await correctLink(db, writer(), id, {
            linkId: body.linkId,
            type: body.type,
            percentBp: body.percentBp,
          }),
        )
      // INV-63 (D3 v224): a link the entity's team declared, accepted or refused with a reason.
      case 'accept_link':
        return answer(await acceptLink(db, writer(), id, { linkId: body.linkId }))
      case 'refuse_link':
        return answer(
          await refuseLink(db, writer(), id, { linkId: body.linkId, reason: body.reason }),
        )
      // D3 v232 4: an entity's status the team declared, confirmed, not retained, or reopened.
      case 'confirm_entity_status':
        return answer(
          await confirmEntityStatus(db, writer(), id, {
            organisationId: body.organisationId,
            documentId: body.documentId,
            sourceName: body.sourceName,
            consultedOn: body.consultedOn,
          }),
        )
      case 'not_retain_entity_status':
        return answer(
          await notRetainEntityStatus(db, writer(), id, {
            organisationId: body.organisationId,
            reason: body.reason,
          }),
        )
      case 'cancel_entity_status':
        return answer(
          await cancelEntityStatus(db, writer(), id, { organisationId: body.organisationId }),
        )
      // D3 v232 1 bis: « Valider quand même » a proposal the entity's team discarded.
      case 'validate_discarded_link':
        return answer(
          await validateDiscarded(db, writer(), id, { linkId: body.linkId, reason: body.reason }),
        )
      // D3 v232 2 bis and 2 quater: a report of the team on a read link, closed in block 1.
      case 'correct_reported_link':
        return answer(
          await correctReportedLink(db, writer(), id, {
            reportId: body.reportId,
            from: body.from,
            newPerson: body.newPerson,
            newOrganisation: body.newOrganisation,
            type: body.type,
            percentBp: body.percentBp,
            documentId: body.documentId,
          }),
        )
      case 'remove_reported_link':
        return answer(
          await removeReportedLink(db, writer(), id, {
            reportId: body.reportId,
            reason: body.reason,
          }),
        )
      // D3 v238: a declared link the team reported, accepted as declared or refused.
      case 'accept_reported_link':
        return answer(
          await acceptReportedLink(db, writer(), id, {
            reportId: body.reportId,
            answer: body.answer,
          }),
        )
      case 'refuse_reported_link':
        return answer(
          await refuseReportedLink(db, writer(), id, {
            reportId: body.reportId,
            reason: body.reason,
          }),
        )
      case 'set_aside_link':
        return answer(
          await setAsideLink(db, writer(), id, { linkId: body.linkId, reason: body.reason }),
        )
      case 'remove_link':
        return answer(
          await removeLink(db, writer(), id, { linkId: body.linkId, reason: body.reason }),
        )
      case 'add_link':
        return answer(
          await addLink(db, writer(), id, {
            from: body.from,
            newPerson: body.newPerson,
            newOrganisation: body.newOrganisation,
            to: body.to,
            type: body.type,
            percentBp: body.percentBp,
            sourceDocumentId: body.sourceDocumentId,
          }),
        )
      case 'confirm_beneficial_owner':
        return answer(await confirmBeneficialOwner(db, writer(), id, { personId: body.personId }))
      case 'set_aside_beneficial_owner':
        return answer(
          await setAsideBeneficialOwner(db, writer(), id, {
            personId: body.personId,
            reason: body.reason,
          }),
        )
      case 'cancel_beneficial_owner':
        return answer(
          await cancelBeneficialOwner(db, writer(), id, {
            personId: body.personId,
            reason: body.reason,
          }),
        )
      case 'add_other_means_control':
        return answer(
          await addOtherMeansControl(db, writer(), id, {
            personId: body.personId,
            newPerson: body.newPerson,
            reason: body.reason,
          }),
        )
      case 'reject':
        return file(
          await rejectFile(db, writer(), id, {
            reason: str(body, 'reason') ?? '',
            sharedReason: str(body, 'sharedReason') ?? '',
          }),
        )
      default:
        return notFound()
    }
  },
  { body: true },
)
