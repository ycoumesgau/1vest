import {
  Badge,
  ButtonLink,
  groupIban,
  Icon,
  List,
  ListItem,
  type Provenance,
  StatusBanner,
} from '@1vest/ui'
import { redirect } from 'next/navigation'
import type { ReactNode } from 'react'
import { renewIdentity } from '@/app/(espace)/profil/dossier/mise-a-jour/actions'
import { InfoStep } from '@/components/info-step'
import { RenewPiece } from '@/components/renew-piece'
import { awaitsCode, confirmedByAllCorrect } from '@/lib/blocks'
import type { Block } from '@/lib/core'
import { ENTERED_CODE, heldByOnevest } from '@/lib/dossier'
import { WRITE } from '@/lib/dossier-edits'
import { checkingMark, enteredMark, enteredValue, inChecking, paymentSentence } from '@/lib/entered'
import { journeySteps, journeyTexts, nextOf, savedAt } from '@/lib/journey'
import { loadOrder } from '@/lib/order'
import { sayer, type Texts } from '@/lib/text'
import { confirmInformation, informationConfirmed } from '../actions'

/** INV-106 « Mise à jour de vos informations ». */
const UPDATE = '/profil/dossier/mise-a-jour'

/** INV-50 « Vos informations sont-elles à jour ? » (D1 `InfosAJour`). */
export default async function Informations({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const x = await sayer()
  const order = await loadOrder(id, { journey: true, entry: true })
  // A direct order whose file is still to make runs the direct rail, which starts at the fund.
  // A rail with no « Vos informations » starts at the fund.
  // A company's order starts there too: this step is his own file (D1 (suite) v64 4 c).
  if (order.flow === 'direct' || order.flow === 'envoye' || order.flow === 'societe')
    redirect(`/souscrire/${id}/fonds`)
  const file = order.file
  const blocks = file?.blocks ?? []
  // 1vest holds the file: in review (D1 suite v12 `DossierRevueAppels`, #963) it takes no
  // change, so the card offers none; the information was confirmed when it was sent, and the step
  // goes on. Refused (not drawn, #981), nothing leads to a change either.
  const held = file ? heldByOnevest(file) : null
  const review = held === 'review' ? file : null
  const sentOn = review?.submittedAt ? x.day(review.submittedAt) : null
  // An account 1vest entered is confirmed apart, with its code: the order goes on (D1 v233).
  // While the file is held INV-101 asks no code, so nothing here sends her to it.
  const entered = held ? undefined : blocks.find((b) => b.kind === 'bank_details' && awaitsCode(b))
  // Back from the code (v235 `InfosAJourCompteControle`): the account in checking, no banner.
  const checking = !entered && blocks.some(inChecking)
  const pending = blocks.filter(confirmedByAllCorrect)
  const confirmed = pending.length === 0 && (await informationConfirmed(id))
  const last = blocks
    .map((b) => b.confirmedByHolderAt ?? b.validatedAt)
    .filter(Boolean)
    .sort()
    .at(-1)
  const expiry = blocks.find((b) => b.kind === 'identity')?.data as
    | { idDocument?: { type?: string; expiresOn?: string } }
    | undefined
  const expiresOn = expiry?.idDocument?.expiresOn
  const soon = expiresOn && Date.parse(expiresOn) - Date.now() < 180 * 86_400_000
  // The piece's one click to its renewal (INV-106): an approved file opens its update in `core`
  // first; an update open already leads there; any other state shows the piece on its INV-101
  // card. Held, no link: in review the piece waits for its end (`DossierRevueAppels`).
  const renewal = held ? undefined : file?.status === 'approved' ? (
    <RenewPiece
      open={renewIdentity.bind(null, file.id)}
      href={UPDATE}
      label={x.say('inv.info.id.update')}
      failed={x.say('inv.dossier.renew.failed')}
      variant="link"
      locale={x.l}
    />
  ) : (
    <a
      className="iv-link iv-t-footnote"
      href={
        file?.status === 'update_due' || file?.status === 'restricted'
          ? UPDATE
          : '/profil/dossier#c-identity'
      }
    >
      {x.say('inv.info.id.update')}
    </a>
  )
  return (
    <InfoStep
      steps={journeySteps(id, 'informations', x, order.flow)}
      texts={{ ...journeyTexts(x), failed: x.say('inv.info.failed') }}
      title={x.say('inv.info.title')}
      saved={savedAt(order.sub, x)}
      by={
        order.prepared && (
          <p className="iv-confirm__by inv-flat">
            <Icon name="person" />
            <span>
              {x.say(review ? 'inv.info.by.held' : 'inv.info.by', {
                name: order.prepared.name,
                date: x.day(order.prepared.at),
              })}
            </span>
          </p>
        )
      }
      card={{
        title: review
          ? sentOn
            ? x.say('inv.info.card.held', { date: sentOn })
            : x.say('inv.info.card')
          : last
            ? x.say('inv.info.card.dated', { date: x.day(last) })
            : x.say('inv.info.card'),
        status: review
          ? { tone: 'info', label: x.say('inv.dossier.held.badge') }
          : entered
            ? { tone: 'warning', label: x.say('inv.entered.info.badge') }
            : checking
              ? { tone: 'info', label: x.say('inv.entered.info.checking') }
              : file?.status === 'approved'
                ? { tone: 'success', label: x.say('inv.info.uptodate') }
                : { tone: 'warning', label: x.say('inv.info.toconfirm') },
        items: blocks.flatMap((b) => itemsOf(b, x, Boolean(held))),
      }}
      entered={
        entered && (
          <StatusBanner
            tone="warning"
            icon="bank"
            title={x.say('inv.entered.info.title')}
            wide
            actions={
              // Back to this order once confirmed (v235 `DossierCompteSaisiConfirmeOrdre`).
              <ButtonLink href={`${ENTERED_CODE}&ordre=${id}`} variant="secondary" size="sm">
                {x.say('inv.entered.info.action')}
              </ButtonLink>
            }
            locale={x.l}
          >
            {`${x.say('inv.entered.info.body')} ${paymentSentence(order.sub.paymentMethod?.method, x)}`}
          </StatusBanner>
        )
      }
      confirmed={confirmed}
      confirm={confirmInformation.bind(null, id)}
      // A block 1vest corrected during the review waits for her confirmation (`core`'s check
      // 12): « Tout est exact » stays, and « Continuer » waits for it; nothing else changes.
      held={
        review && pending.length === 0
          ? {
              text: sentOn
                ? x.say('inv.info.held', { date: sentOn })
                : x.say('inv.info.held.undated'),
              write: (
                <ButtonLink href={WRITE} variant="tertiary" size="sm">
                  {x.say('inv.dossier.held.write')}
                </ButtonLink>
              ),
            }
          : null
      }
      next={nextOf(id, 'informations', order.flow)}
      // Held, the file takes no change from her: no « Modifier une information » (#981 once refused).
      editHref={held ? null : '/profil'}
      editLabel={x.say('inv.info.edit.button')}
      after={
        <>
          <List>
            {soon && expiresOn && held !== 'rejected' && (
              <ListItem
                icon="id-card"
                title={x.say('inv.info.id.expires', { date: x.day(expiresOn) })}
                meta={x.say(review ? 'inv.info.id.expires.held' : 'inv.info.id.expires.meta')}
                trail={renewal}
              />
            )}
            <ListItem
              icon="shield-check"
              title={x.say('inv.info.check')}
              meta={x.say('inv.info.check.meta')}
            />
            {held !== 'rejected' && (
              <ListItem
                icon="edit"
                title={x.say(review ? 'inv.info.edit.held' : 'inv.info.edit')}
                meta={x.say(review ? 'inv.info.edit.held.meta' : 'inv.info.edit.meta')}
              />
            )}
          </List>
          <p className="iv-t-caption iv-muted inv-flat">{x.say('inv.risk')}</p>
        </>
      }
      locale={x.l}
    />
  )
}

/** Where a block's value came from (D0 `Mark`). */
function from(b: Block, x: Texts): Provenance {
  if (b.source === 'holder') return { icon: 'edit', text: x.say('inv.from.you') }
  if (b.source === 'document' || b.source === 'ocr')
    return { icon: 'document', text: x.say('inv.from.document') }
  return { icon: 'person', text: x.say('inv.from.adviser', { date: x.day(b.createdAt) }) }
}

const country = (code: string, x: Texts) => {
  try {
    return new Intl.DisplayNames([x.l], { type: 'region' }).of(code) ?? code
  } catch {
    return code
  }
}

/** A block as the card's lines (D1 `InfosAJour`): what the client recognises, never a code. */
function itemsOf(
  b: Block,
  x: Texts,
  /** 1vest holds the file: an account awaiting her code is not called for here. */
  held = false,
): { label: string; value: ReactNode; from?: Provenance }[] {
  const d = b.data as {
    civility?: string
    firstNames?: string
    lastName?: string
    address?: { line1?: string; postalCode?: string; city?: string }
    email?: string
    phone?: string
    residences?: { country: string }[]
    iban?: string
  }
  switch (b.kind) {
    case 'identity': {
      const civility = d.civility === 'Mme' ? x.say('inv.civility.Mme') : x.say('inv.civility.M')
      const name = `${civility} ${d.firstNames ?? ''} ${String(d.lastName ?? '').toUpperCase()}`
      return [{ label: x.say('inv.info.identity'), value: name.trim(), from: from(b, x) }]
    }
    case 'contact': {
      const a = d.address ?? {}
      return [
        {
          label: x.say('inv.info.address'),
          value: [a.line1, [a.postalCode, a.city].filter(Boolean).join(' ')]
            .filter(Boolean)
            .join(', '),
          from: from(b, x),
        },
        {
          label: x.say('inv.info.contact'),
          value: [d.email, d.phone].filter(Boolean).join(', '),
          from: from(b, x),
        },
      ]
    }
    case 'wealth_and_source_of_funds':
      return [
        {
          label: x.say('inv.info.wealth'),
          value: x.say('inv.info.wealth.value', { date: x.day(b.createdAt) }),
          from: from(b, x),
        },
      ]
    case 'tax_residence': {
      const list = d.residences ?? []
      return [
        {
          label: x.say('inv.info.tax'),
          value: list.map((r) => country(r.country, x)).join(', '),
          from: from(b, x),
        },
      ]
    }
    case 'bank_details':
      // #345 (D1 v233 `InfosAJourCompteSaisi`): the new account 1vest entered, apart.
      if (d.iban && awaitsCode(b)) {
        return [
          {
            label: x.say('inv.info.bank'),
            value: (
              <>
                {enteredValue(b, x)}
                {held ? null : (
                  <>
                    {' '}
                    <Badge tone="warning">{x.say('inv.entered.info.row')}</Badge>
                  </>
                )}
              </>
            ),
            from: { icon: 'mail', text: enteredMark(b, x) },
          },
        ]
      }
      return d.iban
        ? [
            {
              label: x.say('inv.info.bank'),
              value: x.say('inv.info.bank.value', { iban: groupIban(String(d.iban)) }),
              from: inChecking(b) ? { icon: 'check-circle', text: checkingMark(b, x) } : from(b, x),
            },
          ]
        : []
    default:
      return []
  }
}
