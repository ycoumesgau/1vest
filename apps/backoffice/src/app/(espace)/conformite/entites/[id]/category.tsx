import { Badge, Button, ButtonLink } from '@1vest/ui'
import Link from 'next/link'
import type { FileCategory, MifidClass } from '../../../../../lib/core'
import type { Words } from '../../../../../lib/say'
import { categoryAction } from './actions'
import { TeamRows, TeamSizes } from './category-team'
import { ClassChoice } from './class-choice'
import { StatusChoice } from './status-choice'

const CLASSES: readonly MifidClass[] = ['per_se_professional', 'elective_professional', 'retail']

/**
 * BO-42 « 5. Catégorie d'investisseur » (D3 v174 `BO-42-entite`; v186 `BO-42-statut-fia-etats`
 * states 1 to 3): what the entity asks, what the rules propose and why, its pieces, the regulated
 * status it declares and compliance's decision on it, then the class retained. Done, it reads as
 * decided, with « Modifier »; it is edited only while the file is in review.
 */
export function CategoryBlock({
  category,
  open,
  fileId,
  editing,
  editable,
  who,
  w,
}: {
  category: FileCategory
  /** Its open items, as `core` counts them (`review.open.category`). */
  open: number
  fileId: string
  /** `?categorie=modifier`: « Modifier » reopens the form. */
  editing: boolean
  /** The file is in review: compliance decides now. */
  editable: boolean
  /** « Isabelle K. (vous) »: who decided, as staff read it. */
  who: (userId: string | null) => string
  w: Words
}) {
  const { say, locale } = w
  const status = category.regulatedStatus
  // INV-62's answers, once sent (D3 v219 `BO-42-categorie-etats`); an older file reads as v186.
  const team = category.team ?? null
  // Only a declared AIF status is decided here; an insurer's or a bank's is read only (#889).
  const decided = status && !status.fixed ? status : null
  const form = editable && (open > 0 || editing)
  const cls = (c: MifidClass) => say(`bo.cat.class.${c}`)
  const base = `/conformite/entites/${fileId}`
  const sep = say('bo.cat.sep')
  const piece = (kind: string) => say(`bo.req.kind.${kind}`) || kind
  // The pieces the decision rests on, as the file holds them (v186 « Historique »).
  const basis = category.documents
    .filter((d) => d.documentId !== null && (status?.documentIds ?? []).includes(d.documentId))
    .map((d) => piece(d.kind))
  return (
    <section className="iv-box" aria-labelledby="bo42-category">
      <div className={`iv-pointshead${open > 0 ? ' bo-pointshead--todo' : ''}`}>
        <h3 id="bo42-category">{say('bo.cat.title')}</h3>
        <Badge tone={open > 0 ? 'warning' : 'success'}>
          {say(open > 0 ? 'bo.cat.todo' : 'bo.cat.done')}
        </Badge>
      </div>
      <dl className="iv-kv">
        {team ? (
          <TeamRows category={category} team={team} fileId={fileId} editable={editable} w={w} />
        ) : (
          <>
            <dt>{say('bo.cat.requested')}</dt>
            <dd>{cls(category.requested)}</dd>
            <dt>{say('bo.cat.proposed')}</dt>
            <dd>{say('bo.cat.proposed.value', { value: cls(category.proposed) })}</dd>
            <dt>{say('bo.cat.regulated')}</dt>
            <dd>
              {status
                ? say('bo.cat.regulated.declared', {
                    status: say(`bo.cat.status.${status.value}`) || status.value,
                  })
                : say('bo.cat.no')}
            </dd>
            <dt>{say('bo.cat.listed')}</dt>
            <dd>{say(category.proposedBasis.listed ? 'bo.cat.yes' : 'bo.cat.no')}</dd>
          </>
        )}
        <dt>{say('bo.cat.documents')}</dt>
        <dd>
          {category.documents.length === 0
            ? say('bo.cat.documents.none')
            : category.documents.map((d, i) => (
                <span key={d.id}>
                  {i > 0 && sep}
                  <Link
                    className="iv-link"
                    href={`/conformite/dossiers/${fileId}?onglet=pieces&piece=${d.id}`}
                  >
                    {piece(d.kind)}
                  </Link>
                </span>
              ))}
        </dd>
        {status && !form && (
          <>
            <dt>{say('bo.cat.status.title')}</dt>
            <dd>
              {status.decision === 'not_retained' ? (
                <>
                  {say('bo.cat.status.set_aside')}
                  <span className="bo-sub">
                    {say('bo.cat.status.not_retained.by', {
                      who: who(status.decidedBy),
                      date: w.date(status.decidedAt),
                      reason: status.reason ?? '',
                    })}
                  </span>
                </>
              ) : (
                <>
                  {say(`bo.cat.status.cap.${status.value}`) || status.value}
                  {status.decision === 'confirmed' && !status.fixed && (
                    <span className="bo-sub">
                      {basis.length > 0
                        ? say('bo.cat.status.confirmed.on', {
                            who: who(status.decidedBy),
                            date: w.date(status.decidedAt),
                            basis: say('bo.cat.status.basis', { pieces: basis.join(sep) }),
                          })
                        : say('bo.cat.status.confirmed.by', {
                            who: who(status.decidedBy),
                            date: w.date(status.decidedAt),
                          })}
                    </span>
                  )}
                </>
              )}
            </dd>
          </>
        )}
        {category.retained && !form && (
          <>
            <dt>{say('bo.cat.retained')}</dt>
            <dd>
              {cls(category.retained.value)}
              <span className="bo-sub">
                {/* What the decision did to the team's request on option (D3 v223, #1133). */}
                {say(
                  category.retained.request === 'refused'
                    ? category.retained.reason
                      ? 'bo.cat.team.decided.refused.reason'
                      : 'bo.cat.team.decided.refused'
                    : category.retained.request === 'accepted'
                      ? 'bo.cat.team.decided.accepted'
                      : 'bo.cat.retained.by',
                  {
                    who: who(category.retained.by),
                    date: w.date(category.retained.at),
                    reason: category.retained.reason ?? '',
                  },
                )}
              </span>
            </dd>
          </>
        )}
      </dl>
      {team && <TeamSizes team={team} w={w} />}
      {form ? (
        <form action={categoryAction} className="bo-stack">
          <input type="hidden" name="file" value={fileId} />
          {decided && <input type="hidden" name="current" value={decided.decision} />}
          {decided && (
            <StatusChoice
              legend={say('bo.cat.status.title')}
              confirm={say('bo.cat.status.confirm', {
                status: say(`bo.cat.status.cap.${decided.value}`) || decided.value,
              })}
              confirmHelp={say('bo.cat.status.confirm.help')}
              setAside={say('bo.cat.status.set_aside')}
              setAsideHelp={say('bo.cat.status.set_aside.help')}
              reasonLabel={say('bo.cat.status.reason')}
              initial={
                decided.decision === 'confirmed'
                  ? 'confirm'
                  : decided.decision === 'not_retained'
                    ? 'set_aside'
                    : null
              }
              reason={decided.reason ?? ''}
              locale={locale}
            />
          )}
          <ClassChoice
            legend={say('bo.cat.retained')}
            classes={CLASSES.map((c) => ({ value: c, label: cls(c) }))}
            initial={category.retained?.value ?? null}
            request={Boolean(team?.request)}
            note={say('bo.cat.team.refusal.note')}
            reasonLabel={say('bo.cat.team.refusal.label')}
            reason={category.retained?.reason ?? ''}
            locale={locale}
          />
          <div>
            <Button type="submit">{say(decided ? 'bo.cat.save.short' : 'bo.cat.save')}</Button>
          </div>
        </form>
      ) : editable ? (
        <div>
          <ButtonLink as={Link} variant="secondary" href={`${base}?categorie=modifier`}>
            {say('bo.cat.edit')}
          </ButtonLink>
        </div>
      ) : open > 0 ? (
        <p className="bo-sub">{say('bo.cat.closed')}</p>
      ) : null}
    </section>
  )
}
