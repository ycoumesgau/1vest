'use client'

import type { Locale } from '@1vest/i18n'
import {
  Button,
  Dialog,
  type DictationSettle,
  FileDrop,
  FileRow,
  RadioCard,
  RadioCards,
  StatusBanner,
  TextArea,
} from '@1vest/ui'
import { useId, useRef, useState, useTransition } from 'react'
import { UploadCap } from '@/components/file/piece'
import {
  linkWords,
  OWNERSHIP_TEXT_MAX,
  type OwnLink,
  reportSourceWords,
  type Words,
} from '@/lib/entity-ownership'
import { ACCEPT, MAX_BYTES, usePieceUpload } from '../identite/identity-step'
import { type LinkInexact, reportLink } from './actions'

const CHOICES: readonly LinkInexact[] = ['who', 'nature', 'percent', 'missing']

/** « Usufruit de 60 % … » inside a sentence: « Hugues Montclar, usufruit de 60 % … ». */
const lower = (text: string) => text.replace(/^./, (c) => c.toLowerCase())

/**
 * « Signaler une erreur sur ce lien » (D1 (suite) v50 `DetentionLiensEquipe` 11 d, #1217): a link
 * read on a document is never changed by the team, it is reported. The dialog names the link and
 * its source, asks what is inexact (one choice, as the kit's cards), what is exact (required, with
 * dictation), and a piece if one is at hand; sent, the link reads « Erreur signalée » (11 d').
 */
export function LinkReportDialog({
  id,
  link,
  name,
  view,
  place,
  w,
  onClose,
  onDone,
  locale,
}: {
  id: string
  link: OwnLink
  /** The link's holder. */
  name: string
  view: Parameters<typeof linkWords>[0]
  /** Where a piece goes: the entity's holder and its file; none, no drop zone. */
  place: { holderId: string; fileId: string } | null
  w: Words
  onClose: () => void
  onDone: () => void
  locale: Locale
}) {
  const { say } = w
  const [what, setWhat] = useState<LinkInexact | null>(null)
  const [text, setText] = useState('')
  const [piece, setPiece] = useState<{ id: string; name: string } | null>(null)
  const [missing, setMissing] = useState<{ what?: boolean; text?: boolean }>({})
  const [failed, setFailed] = useState<'failed' | 'closed' | null>(null)
  const [busy, start] = useTransition()
  const settle = useRef<DictationSettle | null>(null)
  const field = useId()
  const upload = usePieceUpload(place ?? { holderId: '', fileId: '' }, 'registry_report_evidence')
  const go = () => {
    if (busy || upload.sending) return
    start(async () => {
      // A dictation under way gives its last words first (D0 v90).
      const words = settle.current ? await settle.current() : text
      if (words !== text) setText(words)
      // Said on « Envoyer le signalement », never before.
      const lacks = { what: !what, text: !words.trim() }
      setMissing(lacks)
      if (lacks.what || lacks.text || !what) {
        if (!lacks.what) document.getElementById(field)?.focus()
        return
      }
      setFailed(null)
      const result = await reportLink(id, link.id, {
        inexact: what,
        text: words,
        ...(piece ? { documentId: piece.id } : {}),
      }).catch(() => ({ ok: false, status: 500 }) as const)
      if (result.ok) return onDone()
      if ('fields' in result && result.fields?.text) {
        setMissing({ text: true })
        return
      }
      // The link changed, or was reported, or the file left the team's hands: no retry helps.
      const moved =
        result.status === 409 ||
        result.status === 404 ||
        ('fields' in result && Boolean(result.fields?.linkId))
      setFailed(moved ? 'closed' : 'failed')
    })
  }
  return (
    <Dialog
      open
      wide
      stack
      onClose={onClose}
      title={say('inv.ed.lr.title')}
      locale={locale}
      actions={
        <>
          <Button variant="secondary" onClick={onClose}>
            {say('inv.ed.lr.cancel')}
          </Button>
          {failed !== 'closed' && (
            <Button variant="primary" busy={busy} onClick={go}>
              {say('inv.ed.lr.send')}
            </Button>
          )}
        </>
      }
    >
      {failed && (
        <StatusBanner tone="error" locale={locale}>
          {say(failed === 'closed' ? 'inv.ed.lr.closed' : 'inv.ed.lr.failed')}
        </StatusBanner>
      )}
      <p className="iv-t-subhead inv-flat">
        {say('inv.ed.lr.body', {
          name,
          link: lower(linkWords(view, link, w)).replace(/\.$/, ''),
          source: reportSourceWords(link, w),
        })}
      </p>
      <RadioCards
        legend={say('inv.ed.lr.what')}
        row
        error={missing.what ? say('inv.ed.lr.missing.what') : undefined}
      >
        {CHOICES.map((c) => (
          <RadioCard
            key={c}
            name={`ed-lr-${link.id}`}
            value={c}
            label={say(`inv.ed.lr.what.${c}`)}
            checked={what === c}
            onChange={() => {
              setWhat(c)
              setMissing((m) => ({ ...m, what: false }))
            }}
          />
        ))}
      </RadioCards>
      <TextArea
        id={field}
        label={say('inv.ed.lr.text')}
        value={text}
        onChange={(value) => {
          setText(value.slice(0, OWNERSHIP_TEXT_MAX))
          if (missing.text && value.trim()) setMissing((m) => ({ ...m, text: false }))
        }}
        maxLength={OWNERSHIP_TEXT_MAX}
        rows={2}
        error={missing.text ? say('inv.ed.lr.missing.text') : undefined}
        settle={settle}
        locale={locale}
      />
      {place && (
        <div className="inv-stack inv-gap8">
          <p className="iv-field__label inv-flat">
            {say('inv.ed.lr.piece')} <small>{say('inv.ed.lr.piece.optional')}</small>
          </p>
          {piece ? (
            <FileRow name={piece.name} state="ok" onRemove={() => setPiece(null)} locale={locale} />
          ) : upload.sending ? (
            <FileRow
              name={upload.sending.name}
              state="sending"
              progress={upload.sending.progress}
              locale={locale}
            />
          ) : (
            <>
              {upload.capped && <UploadCap onDismiss={upload.uncap} locale={locale} />}
              {upload.failed && (
                <FileRow
                  name={upload.failed}
                  state="error"
                  message={say('inv.ed.lr.piece.failed')}
                  locale={locale}
                />
              )}
              <FileDrop
                title={say('inv.ed.lr.drop')}
                overTitle={say('inv.ed.lr.drop')}
                hint={say('inv.ed.lr.hint')}
                accept={ACCEPT}
                maxBytes={MAX_BYTES}
                plain
                onFiles={async ([file]) => {
                  if (!file) return
                  const filed = await upload.upload(file)
                  if (filed) setPiece(filed)
                }}
                locale={locale}
              />
            </>
          )}
        </div>
      )}
    </Dialog>
  )
}
