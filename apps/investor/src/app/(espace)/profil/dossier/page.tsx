import { ButtonLink, KeyFacts, List, ListItem, StatusBanner } from '@1vest/ui'
import { notFound, redirect } from 'next/navigation'
import { Dossier } from '@/components/dossier'
import { filePiece, preparePiece } from '@/components/file/actions'
import { SentToast } from '@/components/file/sent-toast'
import { RenewPiece } from '@/components/renew-piece'
import { institutional } from '@/lib/calendar'
import { api, holderId, holderRole, ID } from '@/lib/core'
import { canConfirmAll, dossierOf, groupedIban } from '@/lib/dossier'
import { dossierRoutes, SITUATION, TAX, todayInParis, UPDATE, WRITE } from '@/lib/dossier-edits'
import { writeHref } from '@/lib/file-refused'
import { updatesHerself } from '@/lib/sign-suspended'
import { sayer } from '@/lib/text'
import {
  askBankCode,
  changeBankAccount,
  confirmEnteredAccount,
  confirmUnchanged,
  readBankDocument,
  savePreferences,
} from './actions'
import { openUpdate, renewIdentity } from './mise-a-jour/actions'

/**
 * INV-101 « Mon dossier investisseur » (D1 v219 `Dossier`, `DossierCompte`, `DossierCompteCode`,
 * `DossierCompteEnvoye`; v223 `MDossier` and the states of the code): her file outside a
 * subscription, reached from INV-100 « Profil ». The facts of the file, the piece that expires,
 * the cards with who entered each line, « Tout est exact » after them, and the change of bank
 * account in its card. « Remplacer la pièce », « Mettre à jour », « Ma situation a changé » and
 * the other cards' « Modifier » lead to INV-106 « Mise à jour », whose page is lot 9's (#149).
 * While 1vest holds the file (sent, in review, not approved), none is offered: one banner says
 * why (D1 suite v11 `DossierEnRevue`, #938).
 */
export default async function DossierPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  const query = await searchParams
  const askOnArrival = query.compte === 'code'
  // « Annuler la modification » lands here (#974, D1 suite v16 `MiseAJourOuverte`), and says so.
  const cancelled = query.modification === 'annulee'
  // The code reached from INV-50: back to that order once confirmed (D1 v235).
  const ordre = typeof query.ordre === 'string' && ID.test(query.ordre) ? query.ordre : null
  const x = await sayer()
  const holder = await holderId()
  const file = holder ? await api.file(holder) : null
  // An LP team's member has no file of her own: her group's entities are on « Groupe » (a reminder
  // of an entity's update led here, to a 404).
  if (!file && (await institutional())) redirect('/groupe')
  if (!holder || !file) notFound()
  const [documents, owner, me] = await Promise.all([
    api.documents(holder),
    api.holder(holder),
    api.me(),
  ])
  // Who explains a refusal: her adviser, or 1vest for a direct client (D1 suite v11).
  const adviser =
    owner?.referent || owner?.adviserFirm ? { name: owner.referent?.name || null } : null
  const toAdviser = writeHref(owner, 'investor_file')
  const dossier = dossierOf(file, documents, x, todayInParis(), adviser, me?.user.id ?? null)
  const approved = file.status === 'approved'
  const upToDate = canConfirmAll(dossier.cards)
  const iban = dossier.iban
    ? x.say('inv.dossier.bank.replaces', { iban: groupedIban(dossier.iban) })
    : null
  const place = { holderId: holder, fileId: file.id, category: 'bank_statement_header' }
  // « Modifier » on a file « À jour » (the owner, 8 December 2026; #920 lot 5), by the holder in
  // person alone, as `core` takes it: « Remplacer la pièce » and the situation open the update
  // first, then INV-106; the address and the country go to « Modifier vos coordonnées ».
  const routes = dossierRoutes(file, updatesHerself(owner, await holderRole()))
  // « Remplacer la pièce », and the banner of a piece that ends, with no update open yet: one
  // click opens it in `core`, whatever the piece's end, then INV-106 asks the new piece (D1 v228
  // `MiseAJourRevue`). Once open, the links lead there directly.
  const renew = routes.opens
    ? { open: renewIdentity.bind(null, file.id), failed: x.say('inv.dossier.renew.failed') }
    : null
  const situation = routes.opens
    ? {
        open: openUpdate.bind(null, file.id, 'wealth_and_source_of_funds' as const),
        href: SITUATION,
        failed: x.say('inv.dossier.renew.failed'),
      }
    : null
  // « Résidence fiscale et statut » the same way (#954, D1 suite v12 `MiseAJourFiscalite`).
  const tax = routes.opens
    ? {
        open: openUpdate.bind(null, file.id, 'tax_residence' as const),
        href: TAX,
        failed: x.say('inv.dossier.renew.failed'),
      }
    : null

  return (
    <div className="inv-stack inv-gap24 inv-dossier">
      <div className="inv-wide-only">
        <KeyFacts
          facts={dossier.facts.map((f) => ({ label: f.label, value: f.value, sub: f.small }))}
        />
      </div>
      <div className="inv-narrow-only">
        <KeyFacts
          rows
          facts={dossier.facts.map((f) => ({ label: f.label, value: f.value, sub: f.small }))}
        />
      </div>
      {dossier.asks.map((ask) => (
        // What 1vest asks on the file, at the top (D1 suite v11 `DossierDemande`, #934).
        <StatusBanner
          key={ask.id}
          tone={ask.tone}
          icon={ask.icon}
          role="status"
          title={ask.title}
          wide
          actions={
            ask.go ? (
              <ButtonLink href={ask.go.href} variant={ask.go.variant} size="sm">
                {ask.go.label}
              </ButtonLink>
            ) : undefined
          }
          locale={x.l}
        >
          {ask.body}
        </StatusBanner>
      ))}
      {dossier.held && (
        // 1vest holds the file: one banner says why nothing is offered (D1 suite v11
        // `DossierEnRevue`), « Écrire à 1vest » to INV-105, its subject « Mon dossier ».
        <StatusBanner
          tone={dossier.held.kind === 'rejected' ? 'error' : 'info'}
          icon={
            dossier.held.kind === 'review'
              ? 'hourglass'
              : dossier.held.kind === 'answered'
                ? 'mail'
                : 'info'
          }
          role="status"
          title={dossier.held.title}
          wide
          actions={
            dossier.held.write ? (
              <ButtonLink href={WRITE} variant="secondary" size="sm">
                {x.say('inv.dossier.held.write')}
              </ButtonLink>
            ) : dossier.held.kind === 'rejected' && toAdviser ? (
              // D1 suite v66 3 (#1258): her adviser explains the refusal, she writes to them here.
              <ButtonLink href={toAdviser} variant="secondary" size="sm">
                {x.say('inv.adv.msg.entry')}
              </ButtonLink>
            ) : undefined
          }
          locale={x.l}
        >
          {dossier.held.body}
        </StatusBanner>
      )}
      {dossier.expiring && (
        <StatusBanner
          tone="warning"
          icon="id-card"
          title={dossier.expiring.title}
          wide
          actions={
            renew ? (
              <RenewPiece
                open={renew.open}
                href={UPDATE}
                label={x.say('inv.dossier.update')}
                failed={renew.failed}
                variant="primary"
                locale={x.l}
              />
            ) : routes.held ? undefined : (
              <ButtonLink href={UPDATE} variant="primary" size="sm">
                {x.say('inv.dossier.update')}
              </ButtonLink>
            )
          }
          locale={x.l}
        >
          {dossier.expiring.body}
        </StatusBanner>
      )}
      <section className="inv-stack inv-gap16" aria-labelledby="h-blocs">
        <Dossier
          head={
            <h2 className="iv-t-title-3" id="h-blocs">
              {x.say('inv.dossier.blocks')}
            </h2>
          }
          entered={dossier.entered}
          askOnArrival={askOnArrival}
          returnTo={askOnArrival && ordre ? `/souscrire/${ordre}/informations` : null}
          cards={dossier.cards}
          canConfirm={approved && upToDate}
          // The bar is secondary on this page, banner or not (D1 v219 `Dossier`, v225 `DossierDirect`).
          bannerAction
          updateHref={UPDATE}
          renew={renew}
          situation={situation}
          tax={tax}
          edits={routes.edits}
          held={routes.held}
          frozen={routes.frozen}
          plannedDebitOn={
            file.plannedDebit
              ? { date: file.plannedDebit.date, subscriptionId: file.plannedDebit.subscriptionId }
              : null
          }
          texts={{
            barTitle: x.say('inv.dossier.bar.title'),
            bar: dossier.bar,
            barFailed: x.say('inv.dossier.bar.failed'),
            debit: dossier.debit,
            read: x.say('inv.dossier.bank.read'),
            readPartly: x.say('inv.dossier.bank.read.partly'),
            reading: x.say('inv.file.piece.received'),
            iban: x.say('inv.dossier.bank.iban'),
            ibanShown: x.say('inv.dossier.bank.iban.fictitious'),
            ibanShownPlain: x.say('inv.dossier.bank.iban'),
            ibanHelp: dossier.iban
              ? x.say('inv.dossier.bank.iban.help', { iban: groupedIban(dossier.iban) })
              : null,
            ibanHelpPlain: dossier.iban
              ? x.say('inv.dossier.bank.iban.help.plain', { iban: groupedIban(dossier.iban) })
              : null,
            ibanError: x.say('inv.file.bank.iban.error'),
            bic: x.say('inv.file.bank.bic'),
            bicError: x.say('inv.file.bank.bic.error'),
            holder: x.say('inv.file.bank.holder'),
            holderError: x.say('inv.dossier.bank.holder.error'),
            replaces: iban,
            lock: x.say('inv.dossier.bank.lock'),
            ask: x.say('inv.dossier.bank.ask'),
            askFailed: x.say('inv.dossier.bank.ask.failed'),
            codeLabel: x.say('inv.recap.code.label'),
            sent: x.say('inv.recap.code.sent'),
            resend: x.say('inv.recap.code.resend'),
            wrong: {
              one: x.say('inv.recap.code.wrong.one'),
              other: x.say('inv.recap.code.wrong.other'),
            },
            attempts: {
              title: x.say('inv.recap.code.attempts.title'),
              body: x.say('inv.dossier.bank.attempts'),
            },
            expired: {
              title: x.say('inv.recap.code.expired.title'),
              body: x.say('inv.recap.code.expired'),
            },
            confirm: x.say('inv.dossier.bank.confirm'),
            back: x.say('inv.dossier.bank.back'),
            cancel: x.say('ui.cancel'),
            failed: x.say('inv.dossier.bank.failed'),
            edit: x.say('ui.edit'),
            done: {
              title: x.say('inv.dossier.bank.sent.title'),
              body: file.plannedDebit
                ? x.say('inv.dossier.bank.sent.body', { date: x.day(file.plannedDebit.date) })
                : '',
              plain: x.say('inv.dossier.bank.sent.body.plain'),
              payment: x.say('inv.dossier.bank.sent.payment'),
            },
            entered: {
              action: x.say('inv.entered.action'),
              note: x.say('inv.entered.note'),
              confirm: x.say('inv.entered.confirm'),
              debit: x.say('inv.entered.debit.body'),
              refused: {
                badge: x.say('inv.entered.refused.badge'),
                title: x.say('inv.entered.refused.title'),
                body: x.say('inv.entered.refused.body'),
                action: x.say('inv.entered.refused.action'),
              },
              confirmed: {
                title: x.say('inv.entered.confirmed.title'),
                body: x.say('inv.entered.confirmed.body'),
                resume: x.say('inv.entered.confirmed.resume'),
              },
            },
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
          actions={{
            read: readBankDocument.bind(null, file.id),
            ask: askBankCode.bind(null, file.id),
            change: changeBankAccount.bind(null, file.id),
            confirm: confirmUnchanged.bind(null, file.id),
            confirmEntered: confirmEnteredAccount,
            send: { prepare: preparePiece.bind(null, place), file: filePiece.bind(null, place) },
          }}
          // #1110 (D1 (suite) v37 `DurabiliteSuite`, B2 to B5): her preferences, from her file.
          preferences={
            file.eltif
              ? {
                  save: savePreferences,
                  saved: x.say('inv.prefs.saved'),
                  texts: {
                    title: x.say('inv.test.sustainability.title'),
                    S1: x.say('inv.prefs.S1'),
                    S1help: x.say('inv.test.S1.help'),
                    no: x.say('inv.test.S1.no'),
                    yes: x.say('inv.test.S1.yes'),
                    yesDesc: x.say('inv.prefs.S1.yes.desc'),
                    S2: x.say('inv.prefs.S2'),
                    S2help: x.say('inv.test.S2.help'),
                    criteria: {
                      taxonomy: {
                        label: x.say('inv.test.S2.taxonomy'),
                        description: x.say('inv.test.S2.taxonomy.desc'),
                      },
                      sfdr: {
                        label: x.say('inv.test.S2.sfdr'),
                        description: x.say('inv.test.S2.sfdr.desc'),
                      },
                      pai: {
                        label: x.say('inv.test.S2.pai'),
                        description: x.say('inv.test.S2.pai.desc'),
                      },
                    },
                    share: x.say('inv.test.S2.share'),
                    shareValue: x.say('inv.test.S2.share.value'),
                    choose: x.say('inv.test.S2.share.choose'),
                    topics: x.say('inv.test.S2.topics'),
                    topic: {
                      climate: x.say('inv.test.S2.topic.climate'),
                      social: x.say('inv.test.S2.topic.social'),
                      anti_corruption: x.say('inv.test.S2.topic.anti_corruption'),
                    },
                    note: x.say('inv.prefs.note'),
                    cancel: x.say('ui.cancel'),
                    save: x.say('inv.prefs.save'),
                    errors: {
                      none: x.say('inv.prefs.error.none'),
                      share: x.say('inv.test.S2.error.share'),
                      topic: x.say('inv.test.S2.error.topic'),
                    },
                    failed: x.say('inv.prefs.failed'),
                  },
                }
              : null
          }
          locale={x.l}
        />
      </section>
      {/* While 1vest holds it, nothing is modified: the list goes too (v11). */}
      {!routes.frozen && (
        <List>
          <ListItem
            icon="edit"
            title={x.say('inv.dossier.note.edit')}
            meta={x.say('inv.dossier.note.edit.body')}
          />
          {file.suitability?.type === 'adviser_attestation' ? (
            <ListItem
              icon="person"
              title={x.say('inv.dossier.note.adviser')}
              meta={x.say('inv.dossier.note.adviser.body')}
            />
          ) : (
            // A direct client writes to the investor service (D1 v225 `DossierDirect`).
            <ListItem
              icon="mail"
              title={x.say('inv.dossier.note.question')}
              meta={x.say('inv.dossier.note.question.body')}
            />
          )}
        </List>
      )}
      {/* The kit's Toast atop the file, which stays « À jour »; said only once no update is open. */}
      {cancelled && !file.update && (
        <SentToast text={x.say('inv.update.open.cancelled')} page="/profil/dossier" locale={x.l} />
      )}
    </div>
  )
}
