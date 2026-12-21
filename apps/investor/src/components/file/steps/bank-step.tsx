import { readBankDocument } from '@/app/(espace)/profil/dossier/actions'
import { filePiece, preparePiece, saveBlock } from '@/components/file/actions'
import { Bank } from '@/components/file/bank'
import { stepContact } from '@/lib/contact'
import { api } from '@/lib/core'
import { loadFileStep } from '@/lib/file-context'
import { dataOf } from '@/lib/file-step'
import { journeySteps, journeyTexts, nextOf, oneBlock } from '@/lib/journey'
import { pieceCapture } from '@/lib/piece-capture'
import { readerTexts } from '@/lib/reader-texts'
import { sayer } from '@/lib/text'

/**
 * INV-45 « Coordonnées bancaires » (D1 v201 `BanqueNonLue`, v203 `BanqueArrivee` and `BanqueBic`;
 * step 7 of the direct rail, 6 of the file on its own): the block `bank_details` of the holder's
 * file and its RIB, filed in the file as `bank_statement_header`.
 */
export async function BankStep({ id, back }: { id?: string; back?: string | null }) {
  const x = await sayer()
  const { flow, holder, file, owner } = await loadFileStep(id)
  const civility = dataOf(file.blocks, 'identity').civility ?? owner?.person?.civility
  const g = civility === 'Mme' ? 'f' : 'm'
  const block = file.blocks.find((b) => b.kind === 'bank_details')
  const data = dataOf(file.blocks, 'bank_details')
  const documentId = typeof data.documentId === 'string' ? data.documentId : null
  const named = documentId
    ? (await api.documents(holder)).find((d) => d.id === documentId)
    : undefined
  const place = { holderId: holder, fileId: file.id, category: 'bank_statement_header' }
  return (
    <Bank
      steps={oneBlock(journeySteps(id ?? '', 'banque', x, flow), back)}
      // Reached by « Modifier » on INV-106 (#974): back to the update once saved.
      next={back ?? nextOf(id ?? '', 'banque', flow)}
      initial={data}
      savedAt={block?.createdAt ?? null}
      save={saveBlock.bind(null, file.id, 'bank_details')}
      piece={
        documentId ? { id: documentId, name: named?.title ?? x.say('inv.file.bank.rib') } : null
      }
      send={{
        prepare: preparePiece.bind(null, place),
        file: filePiece.bind(null, place),
        capture: pieceCapture(x, place),
      }}
      texts={{
        title: x.say('inv.file.bank.title'),
        lead: x.say('inv.file.bank.lead'),
        rib: x.say('inv.file.bank.rib'),
        knowTitle: x.say('inv.file.bank.know'),
        know: [
          x.say('inv.file.bank.know.name'),
          x.say('inv.file.bank.know.eea'),
          x.say('inv.file.bank.know.first'),
        ],
        account: x.say('inv.file.bank.account'),
        iban: x.say('inv.file.bank.iban'),
        ibanHelp: x.say('inv.file.bank.iban.help'),
        ibanError: x.say('inv.file.bank.iban.error'),
        bic: x.say('inv.file.bank.bic'),
        bicHelp: x.say('inv.file.bank.bic.help'),
        bicError: x.say('inv.file.bank.bic.error'),
        bicCountry: x.say('inv.file.bank.bic.country'),
        outside: {
          title: x.say('inv.file.planned'),
          body: x.say(
            owner?.adviserFirmId ? 'inv.file.bank.outside.advised' : 'inv.file.bank.outside.direct',
          ),
        },
        holder: x.say('inv.file.bank.holder'),
        joint: x.say('inv.file.bank.joint'),
        lock: x.say('inv.file.bank.lock'),
        waitTitle: x.say('inv.file.bank.wait'),
        waitBody: x.say('inv.file.bank.wait.body'),
        cue: x.say('inv.file.bank.cue'),
        piece: {
          drop: x.say('inv.file.bank.drop'),
          over: x.say('inv.ask.drop.over'),
          hint: x.say('inv.file.drop.hint'),
          phone: x.say('inv.file.piece.phone'),
          camera: x.say('inv.file.piece.camera'),
          received: x.say('inv.file.piece.received'),
          kept: x.say('inv.file.bank.kept'),
          failed: x.say('inv.ask.send.failed'),
          type: x.say('inv.ask.send.type'),
          size: x.say('inv.ask.send.size'),
        },
      }}
      journey={journeyTexts(x, flow)}
      contact={stepContact(x, g, { owner, holder, file }, 'outside_eea')}
      // The rail reads the RIB dropped (D1 `Banque`; #933).
      reader={{
        read: readBankDocument.bind(null, file.id),
        store: `${file.id}:bank_details`,
        texts: readerTexts(x, g),
      }}
      locale={x.l}
    />
  )
}
