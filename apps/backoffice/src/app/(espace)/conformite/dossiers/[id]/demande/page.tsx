import { Icon } from '@1vest/ui'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { draftFor } from '../../../../../../lib/copilot'
import { bo, holderName, holderOf } from '../../../../../../lib/core'
import { dueFieldError } from '../../../../../../lib/emailed'
import { words } from '../../../../../../lib/say'
import { Outcome, one, Page, type Query } from '../../../../_parts/frame'
import { RequestComposer } from '../../../../_parts/request'
import { personRequestPoint } from '../../../entites/[id]/person-reports'
import { pointRequestMode, SentFromPoint } from '../../../entites/[id]/registers'

export const dynamic = 'force-dynamic'

/** BO-24 from a file (BO-41's « Ouvrir une demande »): compliance asks the holder for a piece. */
export default async function FileRequest({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>
  searchParams: Query
}) {
  const { id } = await params
  const query = await searchParams
  const w = await words()
  const { say } = w
  const file = await bo.file(id)
  // An approved file, its update due or not, may be asked too: the request returns it to review
  // (the owner's rule, S-A step 9); its orders in progress wait on it until it is approved again.
  if (!file) notFound()
  const approved = ['approved', 'update_due'].includes(file.status)
  const name = holderName(await holderOf(file.holderId))
  const base = `/conformite/dossiers/${id}`
  // From a registers point of BO-42 (D3 v187 `BO-42-registres-etats` 5): an open point of the
  // latest consultation, its subject taken from it; back to the registers.
  const gap = file.registers?.gaps.find((g) => g.id === one(query.point) && g.closedAt === null)
  // From a report of an error of the register (D3 v219 « Demander une pièce »): an open one, its
  // lines the subject; the request is tied to it and the report stays open.
  const report = gap
    ? undefined
    : file.registryReports?.find((r) => r.id === one(query.signalement) && r.state === 'open')
  const point = gap
    ? {
        id: gap.id,
        subject: say('bo.reg.request.point.value', {
          element:
            gap.element === 'company'
              ? say('bo.reg.point.company')
              : say(`bo.reg.el.${gap.element}`),
        }),
      }
    : report?.person
      ? personRequestPoint(report, say)
      : report?.link
        ? // A link reported in block 1 (D3 v232 2): the subject chosen as any request's.
          { id: report.id, field: 'registryReportId' as const, subject: null }
        : report
          ? {
              id: report.id,
              field: 'registryReportId' as const,
              subject: say('bo.reg.request.point.value', {
                element: report.lines.map((l) => say(`bo.reg.report.line.${l}`)).join(', '),
              }),
            }
          : null
  const from = point ? `/conformite/entites/${id}` : `${base}?onglet=decision`
  // « Voir la demande » (v187 state 5): the point's request, read. « Demander un élément »
  // composes a new one, which then becomes the point's (`2026-12-06-company-register.md`).
  const asked = one(query.demande)
  const mode = pointRequestMode(gap ? gap.requestId : report?.request?.id, asked)
  const sent = mode === 'read' && asked ? await bo.request(asked) : null
  // A request is read whatever the file's state (a refused file keeps its points); one is
  // composed only on a file that may be asked.
  if (mode === 'none' || (mode === 'read' && !sent)) notFound()
  if (mode === 'compose' && !(approved || ['in_review', 'info_requested'].includes(file.status)))
    notFound()
  const reading = sent !== null && point !== null
  // A refused due date is said under its field (D3 v209 `BO-24-dossier-etats` 3).
  const dueError = dueFieldError(one(query.erreur), w)
  return (
    <Page title={say(reading ? 'bo.reg.request.title' : 'bo.compose.page')}>
      <Outcome query={dueError ? { ...query, erreur: undefined } : query} w={w} />
      <div className="bo-head">
        <Link className="iv-link iv-link--back" href={from}>
          <Icon name="chevron-left" />
          {say(point ? 'bo.reg.request.back' : 'bo.compose.back.file', { name })}
        </Link>
      </div>
      {/* What sending would do: said before a request is composed, not over one sent. */}
      {approved && !reading && (
        <p className="iv-note" style={{ marginBottom: 16 }}>
          <Icon name="info" />
          <span>{say('bo.compose.reopen')}</span>
        </p>
      )}
      {reading && sent && point ? (
        <SentFromPoint
          name={name}
          point={point.subject ?? sent.subject}
          registers={`/conformite/entites/${id}`}
          to={sent.addressee ?? null}
          status={sent.status}
          w={w}
        />
      ) : (
        <RequestComposer
          target="file"
          id={id}
          back={
            report
              ? `${base}/demande?signalement=${report.id}`
              : point
                ? `${base}/demande?point=${point.id}`
                : `${base}/demande`
          }
          cancel={from}
          context={name}
          investor={name}
          adviser={null}
          lines={[]}
          open={file.requests.filter((r) => r.status === 'open')}
          draft={await draftFor(one(query.brouillon), 'file', id)}
          point={point}
          dueDefault={await bo.requestDueDefault()}
          dueError={dueError}
          w={w}
        />
      )}
    </Page>
  )
}
