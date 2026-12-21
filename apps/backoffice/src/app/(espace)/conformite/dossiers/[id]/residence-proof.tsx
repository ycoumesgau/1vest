import { inCountry, theCountry } from '@1vest/i18n'
import { Icon } from '@1vest/ui'
import Link from 'next/link'
import type { InvestorFile } from '../../../../../lib/core'
import type { Words } from '../../../../../lib/say'
import { countryName } from '../../../../../lib/update-review'
import { Region } from '../../../_parts/region'

/**
 * BO-41 on the proof of a new tax residence the adviser joined (D3 v196
 * `BO-41-mise-a-jour-justificatif-etats` states 1 to 3): the piece in the « Résidence fiscale »
 * block, beside her declaration; its fields as the adviser checked them, each saying how it came
 * (read, corrected or typed), the country read against the one she declared, and who joined it.
 * It completes her declaration: her signature alone sets her residence, and the proof of address
 * her update asks of her stays hers.
 */

type Proof = NonNullable<InvestorFile['residenceProof']>

const FIELDS = ['type', 'country', 'name', 'date'] as const

/** `1 page · lue automatiquement · remise en rendez-vous, reçue le 02/12/2026`. */
function metaOf(proof: Proof, she: boolean, w: Words) {
  const { say } = w
  const read = Object.values(proof.read).some((r) => r !== null)
  // Only a piece she deposited herself is named as hers (« déposée par la cliente »).
  const src = proof.source
    ? say(`bo.resproof.src.${proof.source}${proof.source === 'client_upload' && she ? '.f' : ''}`)
    : ''
  return [
    proof.pages === 1
      ? say('bo.resproof.pages.one')
      : proof.pages
        ? say('bo.resproof.pages', { n: proof.pages })
        : '',
    read ? say('bo.resproof.read') : '',
    [src, proof.receivedOn ? say('bo.resproof.received', { date: w.date(proof.receivedOn) }) : '']
      .filter(Boolean)
      .join(', '),
  ]
    .filter(Boolean)
    .join('\u00a0· ')
}

/** « À contrôler » while her block waits; « Acceptée » once its validation checked the proof. */
function ProofState({ checked, w }: { checked: boolean; w: Words }) {
  return checked ? (
    <span className="iv-badge iv-badge--success">{w.say('bo.piece.state.accepted')}</span>
  ) : (
    <span className="iv-badge iv-badge--info">{w.say('bo.piece.state.received')}</span>
  )
}

/** « la Belgique »: the country with the article the sentence takes. */
const which = (iso: string, w: Words) =>
  iso ? theCountry(iso, countryName(iso, w) || iso, w.locale) : ''

/**
 * A field's value in words: its kind named, a country named plainly, a day as a day. The
 * table says « Belgique »; the article belongs to the sentences that name it (`which`).
 */
function inWords(key: (typeof FIELDS)[number], value: string, w: Words) {
  if (!value) return ''
  if (key === 'type') return w.say(`bo.resproof.type.${value}`) || value
  if (key === 'country') return countryName(value, w) || value
  if (key === 'date') return w.date(value)
  return value
}

/** « Lu sur le justificatif », « Corrigé par le conseiller » with what was read, « Saisi ». */
function originOf(key: (typeof FIELDS)[number], proof: Proof, w: Words) {
  const mark = proof.marks[key] ?? 'typed'
  if (mark !== 'corrected') return { text: w.say(`bo.resproof.mark.${mark}`), was: '' }
  const was = proof.read[key] ?? ''
  return {
    text: w.say('bo.resproof.mark.corrected'),
    was: was ? w.say('bo.resproof.mark.corrected.was', { value: inWords(key, was, w) }) : '',
  }
}

/** The proof's box, as it reads in the « Résidence fiscale » block; nothing without a proof. */
export function ResidenceProofBox({
  proof,
  checked = false,
  name,
  she,
  id,
  w,
}: {
  proof: Proof
  /** Her block validated: compliance checked the proof with it. */
  checked?: boolean
  /** The holder's name, as the gap's banner names her. */
  name: string
  she: boolean
  /** The box's own id, for its table's region. */
  id: string
  w: Words
}) {
  const { say } = w
  const f = (key: string) => (she ? `${key}.f` : key)
  const declared = which(proof.declared, w)
  const readCountry = which(proof.fields.country ?? '', w)
  return (
    <section className="bo-subcard bo-stack" aria-labelledby={id}>
      <div className="iv-box__head">
        <h4 className="bo-subcard__title" id={id}>
          {say('bo.resproof.title')}
        </h4>
        <ProofState checked={checked} w={w} />
      </div>
      <div className="iv-file">
        <span className="iv-file__thumb">
          <Icon name="document" />
        </span>
        <span className="iv-file__text">
          <span className="iv-file__name">{proof.title}</span>
          <span className="iv-file__meta">{metaOf(proof, she, w)}</span>
        </span>
        <a
          aria-haspopup="dialog"
          className="iv-button iv-button--tertiary iv-button--sm"
          href={`/piece/${proof.documentId}`}
          rel="noreferrer"
        >
          {say('bo.resproof.see')}
          <span className="iv-sr">{say('bo.hit.source.newtab')}</span>
        </a>
      </div>
      {!proof.matches && (
        <div className="iv-banner iv-banner--warning" role="status">
          <Icon name="warning" />
          <div className="iv-banner__body">
            <b>{say('bo.resproof.differs', { read: readCountry, name, declared })}</b>
            {/* « En le sachant » only of a gap there at the join: she may declare again since. */}
            {proof.knowingly && <>{say('bo.resproof.differs.knew')} </>}
            {say('bo.resproof.differs.what')}
          </div>
        </div>
      )}
      <Region cls="iv-datatable-wrap iv-flat" by={id}>
        <table className="iv-datatable iv-datatable--compact">
          <caption className="iv-sr">{say('bo.resproof.caption')}</caption>
          <thead>
            <tr>
              <th scope="col" style={{ width: '30%' }}>
                {say('bo.update.col.field')}
              </th>
              <th scope="col">{say('bo.resproof.col.value')}</th>
              <th scope="col" style={{ width: '36%' }}>
                {say('bo.resproof.col.origin')}
              </th>
            </tr>
          </thead>
          <tbody>
            {FIELDS.map((key) => {
              const origin = originOf(key, proof, w)
              return (
                <tr key={key}>
                  <th scope="row">{say(`bo.resproof.field.${key}`)}</th>
                  <td>
                    {inWords(key, proof.fields[key] ?? '', w) || say('bo.field.empty')}
                    {key === 'country' && !proof.matches && (
                      <span className="bo-sub">
                        <span className="iv-result iv-result--look">
                          <Icon name="visibility" />
                          {say('bo.resproof.gap')}
                        </span>
                      </span>
                    )}
                  </td>
                  <td>
                    {origin.text}
                    {origin.was && <span className="bo-sub">{origin.was}</span>}
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </Region>
      {proof.matches && (
        <p className="iv-todo iv-todo--done">
          <Icon name="check-circle" className="iv-todo__icon" />
          <span>{say(f('bo.resproof.matches'), { country: declared })}</span>
        </p>
      )}
      <p className="bo-sub">
        {proof.by.firm
          ? say('bo.resproof.by', {
              name: proof.by.name,
              firm: proof.by.firm,
              date: w.date(proof.joinedAt),
            })
          : say('bo.resproof.by.nofirm', {
              name: proof.by.name,
              date: w.date(proof.joinedAt),
            })}{' '}
        {say(f('bo.resproof.by.what'))}
      </p>
    </section>
  )
}

/**
 * The « Résidence fiscale » card while she has declared her new country and not signed her new
 * self-certification (state 1): her declaration in one line, what is left to do, the proof the
 * adviser joined, and the buttons. « Valider le bloc » waits for her signature, which is what
 * sets her residence; « Demander un élément » stays open while compliance may ask (her update
 * due, or in review).
 */
export function DeclaredChangeCard({
  change,
  proof,
  reminded,
  name,
  she,
  askHref,
  canAsk,
  compliance,
  w,
}: {
  change: { residenceCountry: string; declaredOn: string }
  proof: Proof | null
  reminded: { at: string; side: 'partner' | 'staff' | 'system' } | null
  name: string
  she: boolean
  askHref: string
  /** « Demander un élément »: compliance, on a file due or in review. */
  canAsk: boolean
  /** The disabled « Valider le bloc » and its reason: compliance's. */
  compliance: boolean
  w: Words
}) {
  const { say } = w
  const f = (key: string) => (she ? `${key}.f` : key)
  const id = 'bo41m-declared'
  // A reminder from the schedule is nobody's to name: only an adviser's or 1vest's is said.
  const note =
    reminded && reminded.side !== 'system'
      ? say(
          reminded.side === 'partner'
            ? 'bo.resproof.todo.reminded'
            : 'bo.resproof.todo.reminded.staff',
          { date: w.date(reminded.at) },
        )
      : ''
  return (
    <div className="bo-subcard bo-stack">
      <div className="iv-box__head">
        <h3 className="bo-subcard__title" id={id}>
          {say('bo.reviews.block.tax_residence')}
        </h3>
        <span className="iv-badge iv-badge--neutral">{say('bo.resproof.declared.badge')}</span>
      </div>
      <dl className="iv-kv">
        <dt>{say('bo.resproof.declared')}</dt>
        <dd>
          {say('bo.resproof.declared.value', {
            in: inCountry(
              change.residenceCountry,
              countryName(change.residenceCountry, w) || change.residenceCountry,
              w.locale,
            ),
            date: w.date(change.declaredOn),
          })}
        </dd>
        <dt>{say('bo.resproof.todo')}</dt>
        <dd>
          {say('bo.resproof.todo.sign')}
          <span className="bo-sub">
            {[say(f('bo.resproof.todo.alone')), note].filter(Boolean).join(' ')}
          </span>
        </dd>
      </dl>
      {proof && <ResidenceProofBox proof={proof} name={name} she={she} id={`${id}-proof`} w={w} />}
      {compliance && (
        <>
          <div className="bo-actions">
            {canAsk && (
              <Link className="iv-button iv-button--tertiary iv-button--sm" href={askHref}>
                {say('bo.update.ask')}
              </Link>
            )}
            <button
              type="button"
              className="iv-button iv-button--secondary iv-button--sm"
              aria-disabled="true"
              aria-describedby={`${id}-why`}
            >
              {say('bo.update.validate')}
            </button>
          </div>
          <p className="iv-note" id={`${id}-why`}>
            <Icon name="info" />
            <span>{say('bo.resproof.validate.why')}</span>
          </p>
        </>
      )}
    </div>
  )
}

/**
 * The proof's row in « Pièces de la mise à jour » (state 4): named by its kind, with the day it
 * was joined, the adviser and their firm, and « Saisi par le conseiller ». It is the adviser's
 * piece, not an item asked of her, so it opens in the viewer rather than in a piece's panel.
 */
export function ResidenceProofRow({
  proof,
  checked = false,
  w,
}: {
  proof: Proof
  checked?: boolean
  w: Words
}) {
  const { say } = w
  const type = proof.fields.type ? say(`bo.resproof.type.${proof.fields.type}`) : ''
  const dated =
    type && proof.fields.date
      ? say('bo.resproof.piece.dated', { type, date: w.date(proof.fields.date) })
      : type
  return (
    <tr>
      <td>
        <a
          aria-haspopup="dialog"
          className="iv-link iv-rowlink"
          href={`/piece/${proof.documentId}`}
          rel="noreferrer"
        >
          {say('bo.resproof.piece')}
          <span className="iv-sr">{say('bo.hit.source.newtab')}</span>
        </a>
        <span className="bo-sub">
          {[dated, say('bo.resproof.piece.what')].filter(Boolean).join(' ')}
        </span>
      </td>
      <td>
        {proof.by.firm
          ? say('bo.resproof.piece.added', {
              date: w.date(proof.joinedAt),
              name: proof.by.name,
              firm: proof.by.firm,
            })
          : say('bo.resproof.piece.added.nofirm', {
              date: w.date(proof.joinedAt),
              name: proof.by.name,
            })}
        <span className="bo-sub">{say('bo.resproof.mark.typed')}</span>
      </td>
      <td>
        <ProofState checked={checked} w={w} />
      </td>
    </tr>
  )
}
