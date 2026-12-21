import { COUNTRIES } from '@1vest/places'
import { readProof } from '@/app/(espace)/profil/dossier/mise-a-jour/actions'
import { filePiece, preparePiece, saveBlock, searchAddress } from '@/components/file/actions'
import { Contact } from '@/components/file/contact'
import { api } from '@/lib/core'
import { loadFileStep } from '@/lib/file-context'
import { dataOf, HOST_PIECES, type HostPiece } from '@/lib/file-step'
import { journeySteps, journeyTexts, nextOf, oneBlock } from '@/lib/journey'
import { pieceCapture } from '@/lib/piece-capture'
import { readerTexts } from '@/lib/reader-texts'
import { sayer } from '@/lib/text'

/** `core`'s kinds of proof (`PROOF_TYPES`), in D1's order. */
const PROOF_TYPES = [
  'energy_bill',
  'water_bill',
  'internet_or_landline_bill',
  'tax_notice',
  'home_insurance',
] as const
/** What each of the host's pieces is filed as in the holder's file. */
const HOST_CATEGORY: Record<HostPiece, string> = {
  attestationDocumentId: 'host_attestation',
  idDocumentId: 'host_identity_document',
  proofDocumentId: 'host_proof_of_address',
}

/**
 * INV-42 « Coordonnées » (D1 v201 `CoordonneesNonLue`, v203 `CoordonneesArrivee`; step 4 of the
 * direct rail, 3 of the file on its own): the block `contact` and its pieces, and the tax address
 * of `tax_residence`. `back`: where « Continuer » leads instead of the next step.
 */
export async function ContactStep({ id, back }: { id?: string; back?: string | null }) {
  const x = await sayer()
  const { flow, holder, file, owner } = await loadFileStep(id)
  const contactBlock = file.blocks.find((b) => b.kind === 'contact')
  const taxBlock = file.blocks.find((b) => b.kind === 'tax_residence')
  const contact = dataOf(file.blocks, 'contact')
  const proof = (contact.proof ?? {}) as Record<string, unknown>
  const host = (contact.host ?? {}) as Record<string, unknown>
  const named = [proof.documentId, ...HOST_PIECES.map((key) => host[key])].some(
    (v) => typeof v === 'string',
  )
  const documents = named ? await api.documents(holder) : []
  const pieceOf = (documentId: unknown, fallback: string) =>
    typeof documentId === 'string'
      ? { id: documentId, name: documents.find((d) => d.id === documentId)?.title ?? fallback }
      : null
  const civility = dataOf(file.blocks, 'identity').civility ?? owner?.person?.civility
  const g = civility === 'Mme' ? 'f' : 'm'
  const names = x.l === 'en' ? new Intl.DisplayNames(['en-GB'], { type: 'region' }) : null
  const countries = COUNTRIES.map((c) => ({ value: c.iso2, label: names?.of(c.iso2) ?? c.name }))
  const sendOf = (category: string) => {
    const place = { holderId: holder, fileId: file.id, category }
    return {
      prepare: preparePiece.bind(null, place),
      file: filePiece.bind(null, place),
      capture: pieceCapture(x, place),
    }
  }
  const hostTexts = {
    attestationDocumentId: {
      title: x.say('inv.file.contact.host.attestation'),
      help: x.say('inv.file.contact.host.attestation.help'),
      drop: x.say('inv.file.contact.host.attestation.drop'),
    },
    idDocumentId: {
      title: x.say('inv.file.contact.host.id'),
      help: x.say('inv.file.contact.host.id.help'),
      drop: x.say('inv.file.contact.host.id.drop'),
    },
    proofDocumentId: {
      title: x.say('inv.file.contact.host.proof'),
      help: x.say('inv.file.contact.host.proof.help'),
      drop: x.say('inv.file.contact.host.proof.drop'),
    },
  }
  const piece = {
    over: x.say('inv.ask.drop.over'),
    hint: x.say('inv.file.drop.hint'),
    phone: x.say('inv.file.piece.phone'),
    camera: x.say('inv.file.piece.camera'),
    received: x.say('inv.file.piece.received'),
    failed: x.say('inv.ask.send.failed'),
    type: x.say('inv.ask.send.type'),
    size: x.say('inv.ask.send.size'),
  }
  return (
    <Contact
      steps={oneBlock(journeySteps(id ?? '', 'coordonnees', x, flow), back)}
      // Reached by « Corriger mon adresse » on an item asked (#934): back to its answer page.
      next={back ?? nextOf(id ?? '', 'coordonnees', flow)}
      contact={{
        initial: contact,
        savedAt: contactBlock?.createdAt ?? null,
        save: saveBlock.bind(null, file.id, 'contact'),
      }}
      account={{
        phone: owner?.person?.phone ?? undefined,
        email: owner?.person?.email ?? undefined,
      }}
      tax={{
        initial: dataOf(file.blocks, 'tax_residence'),
        savedAt: taxBlock?.createdAt ?? null,
        save: saveBlock.bind(null, file.id, 'tax_residence'),
      }}
      pieces={{
        proof: pieceOf(proof.documentId, x.say('inv.file.contact.proof.title')),
        attestationDocumentId: pieceOf(
          host.attestationDocumentId,
          hostTexts.attestationDocumentId.title,
        ),
        idDocumentId: pieceOf(host.idDocumentId, hostTexts.idDocumentId.title),
        proofDocumentId: pieceOf(host.proofDocumentId, hostTexts.proofDocumentId.title),
      }}
      send={{
        proof: sendOf('proof_of_address'),
        attestationDocumentId: sendOf(HOST_CATEGORY.attestationDocumentId),
        idDocumentId: sendOf(HOST_CATEGORY.idDocumentId),
        proofDocumentId: sendOf(HOST_CATEGORY.proofDocumentId),
      }}
      search={searchAddress}
      countries={countries}
      texts={{
        title: x.say('inv.file.contact.title'),
        lead: {
          arrival: x.say('inv.file.contact.lead.arrival'),
          received: x.say('inv.file.contact.lead.received'),
          hosted: x.say(`inv.file.contact.lead.hosted.${g}`),
        },
        proofTitle: x.say('inv.file.contact.proof.title'),
        docsTitle: x.say('inv.file.contact.docs'),
        accepted: x.say('inv.file.contact.accepted'),
        acceptedBody: x.say('inv.file.contact.accepted.body'),
        hosted: x.say(`inv.file.contact.hosted.${g}`),
        hostedHelp: x.say('inv.file.contact.hosted.help'),
        hostedOn: x.say('inv.file.contact.hosted.on'),
        host: hostTexts,
        keptAll: x.say('inv.file.contact.kept.all'),
        cue: {
          proof: x.say('inv.file.contact.cue.proof'),
          host: x.say('inv.file.contact.cue.host'),
        },
        coords: x.say('inv.file.contact.coords'),
        home: x.say('inv.file.contact.home'),
        homeHelp: x.say('inv.file.contact.home.help'),
        address: {
          line1: x.say('inv.file.address.line1'),
          line2: x.say('inv.file.address.line2'),
          line2Help: x.say('inv.file.address.line2.help'),
          postalCode: x.say('inv.file.address.postal'),
          city: x.say('inv.file.address.city'),
          country: x.say('inv.file.address.country'),
          countOne: x.say('ui.combo.count.one'),
          countMany: x.say('ui.combo.count.many'),
        },
        proof: x.say('inv.file.contact.proof'),
        proofType: x.say('inv.file.contact.proof.type'),
        proofTypes: PROOF_TYPES.map((value) => ({
          value,
          label: x.say(`inv.file.contact.proof.${value}`),
        })),
        proofDate: x.say('inv.file.contact.proof.date'),
        proofDateHelp: x.say('inv.file.contact.proof.date.help'),
        dateError: x.say('ui.date.help'),
        tax: x.say('inv.file.contact.tax'),
        same: x.say('inv.file.contact.tax.same'),
        sameHelp: x.say('inv.file.contact.tax.same.help'),
        reach: x.say('inv.file.contact.reach'),
        phone: x.say('inv.file.contact.phone'),
        phoneHelp: x.say('inv.file.contact.phone.help'),
        email: x.say('inv.file.contact.email'),
        emailHelp: x.say('inv.file.contact.email.help'),
        wait: {
          title: x.say('inv.file.contact.wait'),
          body: x.say('inv.file.contact.wait.body'),
        },
        waitHosted: {
          title: x.say('inv.file.contact.wait.hosted'),
          body: x.say('inv.file.contact.wait.hosted.body'),
        },
        piece: {
          ...piece,
          drop: x.say('inv.file.contact.drop'),
          kept: x.say('inv.ask.kept'),
        },
        hostPiece: { ...piece, drop: '', kept: '' },
      }}
      journey={journeyTexts(x, flow)}
      // The rail reads the proof dropped (D1 `Coordonnees`; #933).
      reader={{
        read: readProof.bind(null, file.id),
        store: `${file.id}:contact`,
        texts: readerTexts(x, g, 'contact'),
      }}
      locale={x.l}
    />
  )
}
