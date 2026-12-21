import { COUNTRIES, NATIONALITIES } from '@1vest/places'
import type { ReactNode } from 'react'
import { readIdentity } from '@/app/(espace)/profil/dossier/mise-a-jour/actions'
import { filePiece, preparePiece, saveBlock } from '@/components/file/actions'
import { Identity } from '@/components/file/identity'
import { stepContact } from '@/lib/contact'
import { api } from '@/lib/core'
import { loadFileStep } from '@/lib/file-context'
import { dataOf } from '@/lib/file-step'
import { journeySteps, journeyTexts, nextOf } from '@/lib/journey'
import { pieceCapture } from '@/lib/piece-capture'
import { readerTexts } from '@/lib/reader-texts'
import { sayer } from '@/lib/text'

/** `core`'s kinds of identity document (`ID_DOCUMENT_TYPES`), in D1's order. */
const ID_TYPES = ['identity_card', 'passport', 'residence_permit'] as const
/** `core`'s civilities, in D1's order. */
const CIVILITIES = ['Mme', 'M'] as const

/**
 * INV-41 « Identité » (D1 v201 `IdentiteNonLue`, v203 `IdentiteArrivee`; step 3 of the direct
 * rail, 2 of the file on its own): the block `identity` and its document's sides, both filed in
 * the holder's file as `identity_document`. In place in INV-106 (`inline`, D1 v228): the same
 * block with no rail; `fresh` asks a new piece, the current one kept until it comes.
 */
export async function IdentityStep({
  id,
  inline,
}: {
  id?: string
  /** `drop` and `hint` say what the new piece is (`MiseAJourRevue`). */
  inline?: { waiting?: ReactNode; fresh?: boolean; drop?: string; hint?: string }
}) {
  const x = await sayer()
  const { flow, holder, file, owner } = await loadFileStep(id)
  const who = owner?.adviserFirmId ? 'advised' : 'direct'
  const block = file.blocks.find((b) => b.kind === 'identity')
  const data = dataOf(file.blocks, 'identity')
  const g = (data.civility ?? owner?.person?.civility) === 'Mme' ? 'f' : 'm'
  const doc = (data.idDocument ?? {}) as Record<string, unknown>
  const named = [doc.documentId, doc.backDocumentId].some((v) => typeof v === 'string')
  const documents = named ? await api.documents(holder) : []
  const pieceOf = (documentId: unknown) =>
    typeof documentId === 'string'
      ? {
          id: documentId,
          name:
            documents.find((d) => d.id === documentId)?.title ?? x.say('inv.file.identity.piece'),
        }
      : null
  const names = x.l === 'en' ? new Intl.DisplayNames(['en-GB'], { type: 'region' }) : null
  const countries = COUNTRIES.map((c) => ({ value: c.iso2, label: names?.of(c.iso2) ?? c.name }))
  const nationalities = NATIONALITIES.map((n) =>
    x.l === 'en'
      ? { value: n.iso2, label: n.en }
      : { value: n.iso2, label: n.fr, aliases: n.frMasculine === n.fr ? [] : [n.frMasculine] },
  )
  const place = { holderId: holder, fileId: file.id, category: 'identity_document' }
  const piece = {
    over: x.say('inv.ask.drop.over'),
    hint: x.say('inv.file.drop.hint'),
    // In place in INV-106, the update's own words (D1 v228 `MiseAJourRevue`).
    phone: x.say(inline ? 'inv.update.proof.phone' : 'inv.file.piece.phone'),
    camera: x.say('inv.file.piece.camera'),
    received: x.say('inv.file.piece.received'),
    kept: x.say('inv.file.identity.kept'),
    failed: x.say('inv.ask.send.failed'),
    type: x.say('inv.ask.send.type'),
    size: x.say('inv.ask.send.size'),
  }
  return (
    <Identity
      steps={inline ? undefined : journeySteps(id ?? '', 'identite', x, flow)}
      next={inline ? undefined : nextOf(id ?? '', 'identite', flow)}
      inline={
        inline && {
          waiting: inline.waiting,
          // A new piece (D1 v228 `MiseAJourRevue`): its front read, its fields proposed.
          ...(inline.fresh
            ? {
                read: readIdentity.bind(null, file.id),
                readTexts: {
                  doing: x.say('inv.update.review.reading'),
                  check: x.say('inv.update.review.check'),
                  unread: x.say('inv.update.review.unread'),
                  save: x.say('inv.update.review.save'),
                },
              }
            : {}),
        }
      }
      // The rail reads each face dropped (D1 `Identite`, `IdentiteChamps`; #933).
      reader={
        inline
          ? undefined
          : {
              read: readIdentity.bind(null, file.id),
              store: `${file.id}:identity`,
              texts: readerTexts(x, g),
            }
      }
      initial={data}
      savedAt={block?.createdAt ?? null}
      save={saveBlock.bind(null, file.id, 'identity')}
      pieces={
        inline?.fresh
          ? { front: null, back: null }
          : { front: pieceOf(doc.documentId), back: pieceOf(doc.backDocumentId) }
      }
      send={{
        prepare: preparePiece.bind(null, place),
        file: filePiece.bind(null, place),
        capture: pieceCapture(x, place),
      }}
      countries={countries}
      nationalities={nationalities}
      texts={{
        title: x.say('inv.file.identity.title'),
        lead: {
          arrival: x.say('inv.file.identity.lead.arrival'),
          received: x.say('inv.file.identity.lead.received'),
          front: x.say('inv.file.identity.lead.front'),
        },
        piece: x.say('inv.file.identity.piece'),
        pieceHelp: x.say('inv.file.identity.piece.help'),
        backHelp: x.say('inv.file.identity.back.help'),
        bothSides: x.say('inv.file.identity.back.both'),
        bothLabel: x.say('inv.file.identity.side.both'),
        bothScanned: x.say('inv.file.identity.side.both.scanned'),
        sideRow: x.say('inv.file.identity.side.row'),
        cue: {
          front: x.say('inv.file.identity.cue.front'),
          back: x.say('inv.file.identity.cue.back'),
        },
        fields: x.say('inv.file.identity.fields'),
        issuedOn: x.say('inv.file.identity.issued'),
        expiresOn: x.say('inv.file.identity.expires'),
        type: x.say('inv.file.identity.type'),
        types: ID_TYPES.map((value) => ({
          value,
          label: x.say(`inv.file.identity.type.${value}`),
        })),
        number: x.say('inv.file.identity.number'),
        issuingCountry: x.say('inv.file.identity.country'),
        civility: x.say('inv.file.identity.civility'),
        civilities: CIVILITIES.map((c) => ({
          value: c === 'M' ? 'M.' : c,
          label: x.say(`inv.civility.${c}`),
        })),
        lastName: x.say('inv.file.identity.last'),
        birthName: x.say('inv.file.identity.birthname'),
        sameName: x.say('inv.file.identity.same'),
        firstNames: x.say('inv.file.identity.first'),
        firstNamesHelp: x.say('inv.file.identity.first.help'),
        birthDate: x.say('inv.file.identity.born'),
        nationality: x.say('inv.file.identity.nationality'),
        other: x.say('inv.file.identity.other'),
        otherNationality: x.say('inv.file.identity.other.nationality'),
        yes: x.say('inv.yes'),
        no: x.say('inv.no'),
        dateError: x.say('ui.date.help'),
        wait: {
          title: x.say('inv.file.identity.wait'),
          body: x.say('inv.file.identity.wait.body'),
        },
        minor: {
          title: x.say('inv.file.planned'),
          body: x.say(`inv.file.identity.minor.${who}`),
        },
        usNationality: {
          title: x.say('inv.file.planned'),
          body: x.say(`inv.file.identity.us.${who}`),
        },
        front: {
          ...piece,
          drop: inline?.drop ?? x.say('inv.file.identity.drop'),
          hint: inline?.hint ?? piece.hint,
        },
        back: { ...piece, drop: x.say('inv.file.identity.drop.back') },
      }}
      journey={inline ? undefined : journeyTexts(x, flow)}
      contact={{
        minor: stepContact(x, g, { owner, holder, file }, 'minor'),
        us: stepContact(x, g, { owner, holder, file }, 'us_person'),
      }}
      locale={x.l}
    />
  )
}
