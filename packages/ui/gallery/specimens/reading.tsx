import type { Locale } from '@1vest/i18n'
import { useRef, useState } from 'react'
import { DocumentRow, DocumentViewer, SignatureBlock, ViewerPage } from '../../src'
import { eur, funds } from '../data'
import type { Section } from '../types'

// Read the documents before signing (D0 v38): the rows to read, the viewer in reading required,
// and the signature block in two steps. Documents, dates and times are invented.

type Doc = { title: string; pages: number }
const docs: Doc[] = [
  { title: 'Document d’informations clés, part A', pages: 3 },
  { title: 'Règlement du fonds', pages: 6 },
  { title: 'Bulletin de souscription', pages: 2 },
]

// `page` is the page in view, where the viewer opens again; `reached`, the furthest one, for the row.
type Reading = { page: number; reached: number; at?: { date: string; time: string } }

const summary = (locale: Locale) => [
  { label: 'Fonds', value: `${funds.vce3}, part A` },
  { label: 'Montant', value: eur(20_000, locale) },
]
const warning =
  'Avant de signer, prenez connaissance du document d’informations clés et du règlement du fonds. Ce placement présente un risque de perte en capital et une durée de blocage de 8 ans.'
const hint = 'Nous l’envoyons à c•••••@exemple.fr. Il est valable 10 minutes.'

/** The whole flow: « Lire » opens the viewer, the end of the last page reads it, then the code. */
function Flow({ locale }: { locale: Locale }) {
  const [readings, setReadings] = useState<Reading[]>(docs.map(() => ({ page: 1, reached: 1 })))
  const [open, setOpen] = useState<number | undefined>()
  const [code, setCode] = useState<string | undefined>()
  const [signed, setSigned] = useState(false)
  const block = useRef<HTMLDivElement>(null)
  const left = readings.filter((reading) => !reading.at).length
  const firstLeft = () => readings.findIndex((reading) => !reading.at)
  const set = (i: number, change: Partial<Reading>) =>
    setReadings((all) => all.map((reading, at) => (at === i ? { ...reading, ...change } : reading)))
  const minute = (i: number) => `10:${String(43 + i * 4).padStart(2, '0')}`
  const doc = open === undefined ? undefined : docs[open]
  const reading = open === undefined ? undefined : readings[open]
  return (
    <div ref={block}>
      <SignatureBlock
        id="gallery-read-sign"
        title="Signer votre bulletin de souscription"
        summary={summary(locale)}
        warning={warning}
        read={{
          rows: docs.map((item, i) => {
            const state = readings[i]
            const onRead = () => setOpen(i)
            return (
              <DocumentRow
                key={item.title}
                title={item.title}
                type="PDF"
                meta={`PDF · ${item.pages} pages`}
                toRead={
                  state?.at
                    ? { state: 'read', ...state.at, onRead }
                    : state && state.reached > 1
                      ? { state: 'started', page: state.reached, pages: item.pages, onRead }
                      : { state: 'new', onRead }
                }
                locale={locale}
              />
            )
          }),
          left,
          total: docs.length,
          onFirst: () => setOpen(firstLeft()),
        }}
        request={{ onRequest: () => setCode(''), hint }}
        code={
          code === undefined
            ? undefined
            : {
                value: code,
                onChange: setCode,
                hint: 'Code envoyé à c•••••@exemple.fr, valable 10 minutes.',
                onResend: () => undefined,
              }
        }
        onSign={code === undefined ? undefined : () => setSigned(true)}
        signed={
          signed
            ? {
                title: 'Bulletin signé',
                text: 'Signé le 26/11/2026 à 10:58 avec un code reçu par e-mail.',
              }
            : undefined
        }
        locale={locale}
      />
      {doc && reading && open !== undefined && (
        <DocumentViewer
          key={doc.title}
          title={doc.title}
          meta={`Document ${open + 1} sur ${docs.length} · PDF · ${doc.pages} pages`}
          pages={doc.pages}
          page={reading.page}
          onPage={(page) => {
            if (!reading.at) set(open, { page, reached: Math.max(reading.reached, page) })
          }}
          onDownload={() => undefined}
          onClose={() => setOpen(undefined)}
          read={{
            done: Boolean(reading.at),
            at: reading.at,
            left,
            total: docs.length,
            onRead: () => set(open, { at: { date: '26/11/2026', time: minute(open) } }),
            onNext: () => {
              const next = readings.findIndex((item, i) => i !== open && !item.at)
              if (next >= 0) {
                setOpen(next)
                return
              }
              setOpen(undefined)
              // Back to the signature: the focus goes to its gesture.
              requestAnimationFrame(() =>
                block.current?.querySelector<HTMLElement>('.iv-sign__go .iv-button')?.focus(),
              )
            },
          }}
          locale={locale}
        >
          {Array.from({ length: doc.pages }, (_, i) => i + 1).map((n) => (
            <ViewerPage key={n} n={n} locale={locale} />
          ))}
        </DocumentViewer>
      )}
    </div>
  )
}

/** The three rows: not opened, stopped at a page, read. */
function Rows({ locale }: { locale: Locale }) {
  const none = () => undefined
  return (
    <ul className="iv-list iv-list--toread">
      <DocumentRow
        title="Document d’informations clés, part A"
        type="PDF"
        meta="PDF · 3 pages"
        toRead={{ state: 'read', date: '26/11/2026', time: '10:43', onRead: none }}
        locale={locale}
      />
      <DocumentRow
        title="Règlement du fonds"
        type="PDF"
        meta="PDF · 48 pages"
        toRead={{ state: 'started', page: 12, pages: 48, onRead: none }}
        locale={locale}
      />
      <DocumentRow
        title="Bulletin de souscription"
        type="PDF"
        meta="PDF · 6 pages"
        toRead={{ state: 'new', onRead: none }}
        locale={locale}
      />
    </ul>
  )
}

/** The block before and after the reading, on the web and in the app. */
function States({ locale }: { locale: Locale }) {
  const none = () => undefined
  const rows = (read: number) =>
    docs.map((item, i) => (
      <DocumentRow
        key={item.title}
        title={item.title}
        type="PDF"
        meta={`PDF · ${item.pages} pages`}
        toRead={
          i < read
            ? { state: 'read', date: '26/11/2026', time: `10:4${3 + i * 3}`, onRead: none }
            : { state: 'new', onRead: none }
        }
        locale={locale}
      />
    ))
  const block = (id: string, read: number, channel: 'email' | 'faceid') => (
    <SignatureBlock
      id={id}
      title="Signer votre bulletin de souscription"
      summary={summary(locale)}
      warning={warning}
      read={{ rows: rows(read), left: docs.length - read, total: docs.length, onFirst: none }}
      request={{
        channel,
        onRequest: none,
        hint: channel === 'email' ? hint : undefined,
        onFallback: channel === 'faceid' ? none : undefined,
      }}
      locale={locale}
    />
  )
  return (
    <div className="iv-vstack" style={{ gap: 24 }}>
      {block('gallery-read-locked', 1, 'email')}
      {block('gallery-read-done', 3, 'email')}
      <div className="iv-compact" style={{ maxWidth: 390 }}>
        {block('gallery-read-face-locked', 1, 'faceid')}
      </div>
      <div className="iv-compact" style={{ maxWidth: 390 }}>
        {block('gallery-read-face', 3, 'faceid')}
      </div>
    </div>
  )
}

export const readingSections: Section[] = [
  {
    id: 'read-before-signing',
    title: 'Read before signing (D0 v38)',
    specimens: [
      {
        name: 'SignatureBlock with documents to read: « Lire » opens the viewer in reading required; the end of the last page reads it',
        covers: [],
        wide: true,
        Demo: Flow,
      },
      {
        name: 'DocumentRow to read (not opened, stopped at a page, read)',
        covers: [],
        Demo: Rows,
      },
      {
        name: 'SignatureBlock in two steps (locked, all read; the app with Face ID)',
        covers: [],
        Demo: States,
      },
    ],
  },
]
