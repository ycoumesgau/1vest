'use client'

import type { Locale } from '@1vest/i18n'
import { failedText } from '@1vest/portal/refusal'
import {
  AdviserCard,
  AiTag,
  Button,
  ButtonLink,
  CoBrandHeader,
  ColorField,
  FileDrop,
  FileRow,
  Icon,
  IconButton,
  PagePreview,
  StatusBanner,
  TextField,
  Toast,
  Toasts,
} from '@1vest/ui'
import { adjustFirmColor } from '@1vest/ui/firmcolor'
import NextLink from 'next/link'
import { useRouter } from 'next/navigation'
import { useRef, useState, useTransition } from 'react'
import {
  prepareBrandUpload,
  readSite,
  saveBrand,
} from '../app/(espace)/cabinet/personnalisation/actions'
import type { BrandView } from '../lib/core'
import { say } from '../lib/format'
import type { Uploaded } from '../lib/upload'
import { sendToCore } from './send-to-core'

/** What `core` takes as a logo: its types and its weight (`domain/firm/brand.ts`). */
const LOGO_TYPES = ['image/svg+xml', 'image/png', 'image/jpeg']
const MAX_LOGO_BYTES = 256 * 1024

type Shown =
  /** The logo kept by the firm, served by its route. */
  | { kind: 'kept'; src: string; name: string; type: string; fromSite: boolean }
  /** A logo chosen here, not saved yet; an SVG's PNG beside it, for the PDFs. */
  | { kind: 'new'; src: string; name: string; type: string; file: File; raster?: File }
  /** The logo « Relire le site » gave (D2 v201 state 9), kept by `core` until « Enregistrer ». */
  | {
      kind: 'site'
      src: string
      name: string
      type: string
      key: string
      rasterKey?: string
      /** An SVG's PNG drawn here when `core` kept none, sent on « Enregistrer » for the PDFs. */
      raster?: File
      /** The site's logo, white, this one replaces (D2 v211 PAR-61-logo-clair a). */
      darkerThan?: string
    }
  | { kind: 'none' }
type Logo =
  | Shown
  /**
   * A file refused here or by `core` (« PAR-61 · États » 7 and 7 b, D2 v201): the logo before
   * stays in place.
   */
  | {
      kind: 'refused'
      name: string
      /**
       * `too_light`: a white file dropped here (D2 v211 PAR-61-logo-clair c); `site_light`: the
       * site's logo was white and no darker version was found (b).
       */
      reason: 'type' | 'too_large' | 'too_light' | 'site_light'
      size?: number
      before: Shown
    }

/** A weight in whole kilobytes, as the portal's other drop zones say it. */
const kilobytes = (bytes: number) => Math.ceil(bytes / 1024)

const readAsDataUrl = (file: File) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = () => reject(reader.error)
    reader.readAsDataURL(file)
  })

/** `core`'s rule (`domain/firm/logo-contrast.ts`): a logo reads on white from 3:1. */
const LOGO_MIN_CONTRAST = 3
const linear = (c: number) => {
  const v = c / 255
  return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4
}

/**
 * Whether a logo is too light for white, from the average of its opaque pixels, as `core` judges
 * it: only a logo laid on a transparent ground (a tenth of its pixels clear at least); one that
 * fills its own ground is read on it. False when the browser cannot tell (`core` refuses it on
 * « Enregistrer » all the same).
 */
const tooLightHere = (src: string) =>
  new Promise<boolean>((resolve) => {
    const image = new Image()
    image.onload = () => {
      try {
        const canvas = document.createElement('canvas')
        canvas.width = 64
        canvas.height = 64
        const context = canvas.getContext('2d')
        if (!context) return resolve(false)
        context.drawImage(image, 0, 0, 64, 64)
        const { data } = context.getImageData(0, 0, 64, 64)
        let [r, g, b, n, clear] = [0, 0, 0, 0, 0]
        for (let i = 0; i < data.length; i += 4) {
          if ((data[i + 3] ?? 0) < 128) {
            clear++
            continue
          }
          r += data[i] ?? 0
          g += data[i + 1] ?? 0
          b += data[i + 2] ?? 0
          n++
        }
        if (n === 0 || clear < (data.length / 4) * 0.1) return resolve(false)
        const lum = 0.2126 * linear(r / n) + 0.7152 * linear(g / n) + 0.0722 * linear(b / n)
        resolve(1.05 / (lum + 0.05) < LOGO_MIN_CONTRAST)
      } catch {
        resolve(false)
      }
    }
    image.onerror = () => resolve(false)
    image.src = src
  })

/**
 * An SVG drawn as a PNG, 160 px high, for the documents a PDF writes (pdf-lib embeds no SVG);
 * undefined when the browser cannot draw it: the PDF then writes the firm's name.
 */
const rasterOf = (src: string) =>
  new Promise<File | undefined>((resolve) => {
    const image = new Image()
    image.onload = () => {
      const height = 160
      const ratio =
        image.naturalWidth && image.naturalHeight ? image.naturalWidth / image.naturalHeight : 3
      const canvas = document.createElement('canvas')
      canvas.width = Math.min(Math.round(height * ratio), 1600)
      canvas.height = height
      const context = canvas.getContext('2d')
      if (!context) return resolve(undefined)
      context.drawImage(image, 0, 0, canvas.width, canvas.height)
      try {
        canvas.toBlob((blob) =>
          resolve(blob ? new File([blob], 'logo.png', { type: 'image/png' }) : undefined),
        )
      } catch {
        resolve(undefined)
      }
    }
    image.onerror = () => resolve(undefined)
    image.src = src
  })

/**
 * PAR-61's form (D2 v165 « PAR-61 · Double marque »; « PAR-61 · États » 1 to 4, 7 and 8): the
 * logo and the colour on the left, the three places they show on the right, which follow what is
 * typed or chosen; « Enregistrer » saves both. A colour that does not read is proposed in its
 * nearest readable shade, which is saved if no other choice is made.
 */
export function BrandForm({
  firm,
  website,
  brand,
  logoSrc,
  example,
  locale,
}: {
  firm: { name: string; city: string | null }
  /** The firm record's address (PAR-60 « Site internet »), which « Votre site » starts from. */
  website: string | null
  brand: BrandView
  logoSrc: string | null
  /** The adviser whose card the preview shows. */
  example: { name: string; female: boolean } | null
  locale: Locale
}) {
  const router = useRouter()
  const initialLogo: Logo =
    brand.logo && logoSrc
      ? {
          kind: 'kept',
          src: logoSrc,
          name: brand.logo.name,
          type: brand.logo.type,
          fromSite: brand.logo.fromSite,
        }
      : { kind: 'none' }
  const [logo, setLogo] = useState<Logo>(initialLogo)
  // The field shows the colour given (the site's or the one typed), its kept shade beside it.
  const initialColor = brand.accent
    ? (brand.accent.fromSite ? brand.accent.color : brand.accent.original).toUpperCase()
    : ''
  const [color, setColor] = useState(initialColor)
  const [fromSite, setFromSite] = useState<'kept' | 'adjusted' | undefined>(
    brand.accent?.fromSite ? (brand.accent.adjusted ? 'adjusted' : 'kept') : undefined,
  )
  const [toast, setToast] = useState<{ ok: boolean; status?: number } | null>(null)
  const [pending, start] = useTransition()
  // « Votre site »: the address read (the record's, or one typed for this reading only, state
  // 10), the reading under way (state 9), a site that could not be read (state 6), and the
  // colour the last reading gave as the site wrote it, which a save sends as such.
  const [url, setUrl] = useState(website ?? '')
  const [urlError, setUrlError] = useState(false)
  const [unreadable, setUnreadable] = useState(false)
  const [reading, startReading] = useTransition()
  const [readColor, setReadColor] = useState<string | null>(null)
  // Said once a reading has replaced the logo or the colour, for a screen reader.
  const [readDone, setReadDone] = useState(false)
  const byHand = () => {
    setFromSite(undefined)
    setReadColor(null)
  }

  const reread = () =>
    startReading(async () => {
      setUrlError(false)
      setUnreadable(false)
      setReadDone(false)
      const answer = await readSite(url)
      if (!answer.ok) {
        if (answer.error === 'invalid') setUrlError(true)
        else if (answer.error === 'daily_cap') setToast({ ok: false, status: 429 })
        // A reading that failed is state 6, whatever the cause: nothing changes.
        else setUnreadable(true)
        return
      }
      const { logo: read, accent, lightLogo } = answer.reading
      if (!read && !accent && !lightLogo) return setUnreadable(true)
      // What was read replaces what was shown; nothing is saved before « Enregistrer ».
      if (read) {
        const raster =
          read.type === 'image/svg+xml' && !read.rasterKey
            ? await rasterOf(read.dataUrl)
            : undefined
        setLogo({
          kind: 'site',
          src: read.dataUrl,
          name: read.name,
          type: read.type,
          key: read.key,
          rasterKey: read.rasterKey,
          raster,
          ...(read.darkerThan ? { darkerThan: read.darkerThan } : {}),
        })
      } else if (lightLogo) {
        // State b: the white logo is never taken, the logo before stays in place.
        setLogo((before) => ({
          kind: 'refused',
          name: lightLogo,
          reason: 'site_light',
          before: before.kind === 'refused' ? before.before : before,
        }))
      }
      if (accent) {
        setColor((accent.adjusted ? accent.color : accent.original).toUpperCase())
        setFromSite(accent.adjusted ? 'adjusted' : 'kept')
        setReadColor(accent.original)
      }
      setReadDone(true)
    })

  const made = adjustFirmColor(color)
  const typedWrong = color.trim() !== '' && !made
  const visible: Shown = logo.kind === 'refused' ? logo.before : logo
  const shown = visible.kind === 'none' ? undefined : visible.src
  const sentLogo = useRef<{ file: File; uploaded: Uploaded } | null>(null)
  const sentRaster = useRef<{ file: File; uploaded: Uploaded } | null>(null)
  const refuse = (file: File, reason: 'type' | 'too_large' | 'too_light') =>
    setLogo({ kind: 'refused', name: file.name, reason, size: file.size, before: visible })

  const choose = async (files: File[]) => {
    const file = files[0]
    if (!file) return
    if (!LOGO_TYPES.includes(file.type)) return refuse(file, 'type')
    if (file.size > MAX_LOGO_BYTES) return refuse(file, 'too_large')
    const src = await readAsDataUrl(file)
    if (await tooLightHere(src)) return refuse(file, 'too_light')
    const raster = file.type === 'image/svg+xml' ? await rasterOf(src) : undefined
    setLogo({ kind: 'new', src, name: file.name, type: file.type, file, raster })
  }

  /** The new logo sent to `core`'s signed URL, then its PNG; or why not. */
  const send = async (chosen: Extract<Shown, { kind: 'new' }>) => {
    const uploaded = await sendToCore(chosen.file, null, prepareBrandUpload, sentLogo)
    if ('error' in uploaded) return uploaded
    const raster = chosen.raster
      ? await sendToCore(chosen.raster, null, prepareBrandUpload, sentRaster)
      : null
    // Without its PNG, the logo is kept all the same: a PDF writes the firm's name.
    const rasterKey = raster && !('error' in raster) ? raster.key : undefined
    return {
      logo: {
        key: uploaded.key,
        name: chosen.name,
        mimeType: chosen.type,
        ...(rasterKey ? { rasterKey } : {}),
      },
    }
  }

  const save = () =>
    start(async () => {
      const accentChanged = color !== initialColor
      let change = {}
      if (visible.kind === 'new') {
        const sent = await send(visible)
        if ('error' in sent) {
          if (sent.error === 'type' || sent.error === 'too_large') refuse(visible.file, sent.error)
          else setToast({ ok: false, status: sent.error === 'daily_cap' ? 429 : 503 })
          return
        }
        change = sent
      } else if (visible.kind === 'site') {
        // Without its PNG, the logo is kept all the same: a PDF writes the firm's name.
        const raster =
          !visible.rasterKey && visible.raster
            ? await sendToCore(visible.raster, null, prepareBrandUpload, sentRaster)
            : null
        const rasterKey =
          visible.rasterKey ?? (raster && !('error' in raster) ? raster.key : undefined)
        change = {
          logo: {
            key: visible.key,
            name: visible.name,
            mimeType: visible.type,
            ...(rasterKey ? { rasterKey } : {}),
          },
        }
      } else if (visible.kind === 'none' && brand.logo) change = { logo: null }
      const answer = await saveBrand({
        // The colour read is sent as the site wrote it: `core` keeps its readable shade and
        // marks it « reprise de votre site ».
        ...(readColor
          ? { accent: readColor }
          : accentChanged
            ? { accent: color.trim() === '' ? null : (made?.original ?? color.trim()) }
            : {}),
        ...change,
      })
      if (answer.ok) {
        setToast({ ok: true })
        byHand()
        router.refresh()
      } else if (answer.field === 'logo' && visible.kind === 'new') {
        sentLogo.current = null
        refuse(
          visible.file,
          answer.error === 'too_large' || answer.error === 'too_light' ? answer.error : 'type',
        )
      } else setToast({ ok: false, status: answer.status })
    })

  const cardColor = made?.color
  const city = firm.city
  const title = say(
    `partner.brand.preview.card.title${city ? '.city' : ''}${example?.female ? '.f' : ''}` as
      | 'partner.brand.preview.card.title'
      | 'partner.brand.preview.card.title.city'
      | 'partner.brand.preview.card.title.f'
      | 'partner.brand.preview.card.title.city.f',
    locale,
    city ? { city } : undefined,
  )

  return (
    <>
      <p className="iv-t-body iv-muted par-brand__lead">{say('partner.brand.lead', locale)}</p>
      <div className="par-brand__grid">
        <div className="iv-vstack par-brand__fields">
          <section className="iv-box iv-vstack par-brand__box" aria-labelledby="par-brand-site">
            <div className="iv-box__head par-brand__head">
              <h2 id="par-brand-site" className="iv-box__title">
                {say('partner.brand.site.title', locale)}
              </h2>
              <AiTag locale={locale} />
            </div>
            {brand.prepared && (
              <p className="iv-t-body">{say('partner.brand.site.lead', locale)}</p>
            )}
            <TextField
              type="url"
              className="par-brand__url"
              label={say('partner.brand.site.url', locale)}
              value={url}
              autoComplete="url"
              spellCheck={false}
              maxLength={300}
              onChange={(e) => {
                setUrl(e.target.value)
                setUrlError(false)
              }}
              error={urlError ? say('partner.brand.site.invalid', locale) : undefined}
              help={
                url.trim() === (website ?? '').trim() && website ? (
                  say('partner.brand.site.help', locale)
                ) : (
                  <>
                    {say('partner.brand.site.help.typed', locale)}{' '}
                    <NextLink className="iv-link" href="/cabinet">
                      {say('partner.brand.site.help.link', locale)}
                    </NextLink>
                    {say('partner.brand.site.help.end', locale)}
                  </>
                )
              }
              locale={locale}
            />
            <Button
              variant="secondary"
              icon="refresh"
              className="par-brand__reset"
              busy={reading}
              onClick={reread}
            >
              {say('partner.brand.site.read', locale)}
              {reading && (
                <span className="iv-sr">{say('partner.brand.site.reading', locale)}</span>
              )}
            </Button>
            <p className="iv-sr" role="status">
              {readDone ? say('partner.brand.site.done', locale) : ''}
            </p>
            {unreadable && (
              <StatusBanner
                tone="warning"
                role="alert"
                wide
                title={say('partner.brand.site.unreadable.title', locale)}
                locale={locale}
              >
                {say('partner.brand.site.unreadable', locale)}
              </StatusBanner>
            )}
          </section>

          <section className="iv-box iv-vstack par-brand__box" aria-labelledby="par-brand-logo">
            <h2 id="par-brand-logo" className="iv-box__title">
              {say('partner.brand.logo.title', locale)}
            </h2>
            {logo.kind !== 'refused' && logo.kind !== 'none' && (
              <div className="iv-file iv-file--ok">
                <span className="iv-file__thumb">
                  {/* biome-ignore lint/performance/noImgElement: the firm's logo, from its route or a data: URL just chosen, which next/image cannot serve */}
                  <img src={logo.src} alt="" className="par-brand__thumb" />
                </span>
                <span className="iv-file__text">
                  <span className="iv-file__name">{logo.name}</span>
                  <span className="iv-file__meta">
                    <Icon name="check-circle" />
                    {[
                      (logo.kind === 'kept' && logo.fromSite) || logo.kind === 'site'
                        ? say('partner.brand.logo.site', locale)
                        : null,
                      logo.kind === 'site' && logo.darkerThan
                        ? say('partner.brand.logo.darker', locale)
                        : null,
                      say(
                        `partner.brand.logo.kind.${logo.type}` as 'partner.brand.logo.kind.image/png',
                        locale,
                      ),
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </span>
                </span>
                <IconButton
                  icon="delete"
                  label={say('partner.brand.logo.remove', locale)}
                  onClick={() => setLogo({ kind: 'none' })}
                />
              </div>
            )}
            {logo.kind === 'site' && logo.darkerThan && (
              <StatusBanner tone="info" wide locale={locale}>
                {say('partner.brand.logo.darker.note', locale, { name: logo.darkerThan })}
              </StatusBanner>
            )}
            {logo.kind === 'refused' && logo.reason === 'site_light' && (
              <StatusBanner
                tone="warning"
                role="alert"
                wide
                title={say('partner.brand.logo.light.site.title', locale)}
                locale={locale}
              >
                {say('partner.brand.logo.light.site', locale)}
              </StatusBanner>
            )}
            {logo.kind === 'refused' ? (
              <FileRow
                name={logo.name}
                state="error"
                message={
                  logo.reason === 'too_large'
                    ? say('partner.brand.logo.too_large', locale, {
                        size: kilobytes(logo.size ?? 0),
                      })
                    : logo.reason === 'too_light'
                      ? say('partner.brand.logo.light', locale)
                      : logo.reason === 'site_light'
                        ? say('partner.brand.logo.light.site.row', locale)
                        : say('partner.brand.logo.refused', locale)
                }
                onReplace={() => setLogo(logo.before)}
                locale={locale}
              />
            ) : (
              <FileDrop
                title={say('partner.brand.logo.drop', locale)}
                overTitle={say('partner.brand.logo.drop', locale)}
                hint={say('partner.brand.logo.hint', locale)}
                // No filter on the picker or the drop: a file that is not a logo gets its refusal
                // (« PAR-61 · États » 7), never a silent drop.
                onFiles={(files) => void choose(files)}
                locale={locale}
              />
            )}
            <p className="iv-t-footnote iv-muted">{say('partner.brand.logo.note', locale)}</p>
          </section>

          <section className="iv-box iv-vstack par-brand__box" aria-labelledby="par-brand-color">
            <h2 id="par-brand-color" className="iv-box__title">
              {say('partner.brand.color.title', locale)}
            </h2>
            <ColorField
              value={color}
              onChange={(value) => {
                setColor(value)
                byHand()
              }}
              fromSite={fromSite}
              // The picker offers the colour the site gave, the last reading's or the one kept.
              siteColors={[
                ...new Set(
                  [readColor, brand.accent?.fromSite ? brand.accent.original : null]
                    .filter((c): c is string => Boolean(c))
                    .map((c) => c.toLowerCase()),
                ),
              ]}
              firmName={firm.name}
              onUseProposed={(proposed) => {
                setColor(proposed.toUpperCase())
                byHand()
              }}
              onReset={() => {
                setColor('')
                byHand()
              }}
              locale={locale}
            />
            <p className="iv-t-footnote iv-muted">{say('partner.brand.color.note', locale)}</p>
            {color.trim() !== '' && !made?.adjusted && (
              <Button
                variant="tertiary"
                size="sm"
                className="par-brand__reset"
                onClick={() => {
                  setColor('')
                  byHand()
                }}
              >
                {say('partner.brand.color.reset', locale)}
              </Button>
            )}
          </section>
        </div>

        <section
          className="iv-box iv-vstack par-brand__preview"
          aria-labelledby="par-brand-preview"
        >
          <div className="iv-box__head par-brand__head">
            <h2 id="par-brand-preview" className="iv-box__title">
              {say('partner.brand.preview.title', locale)}
            </h2>
            <span className="iv-t-footnote iv-muted">
              {say('partner.brand.preview.count', locale)}
            </span>
          </div>
          {(logo.kind === 'site' && logo.darkerThan) ||
          (logo.kind === 'refused' && logo.reason === 'site_light') ? (
            <p className="iv-t-footnote par-brand__light">
              <Icon name="info" />
              {say(
                logo.kind === 'site'
                  ? 'partner.brand.preview.darker'
                  : 'partner.brand.preview.light',
                locale,
              )}
            </p>
          ) : null}
          <div className="iv-vstack par-brand__place">
            <p className="iv-t-footnote iv-muted">{say('partner.brand.preview.head', locale)}</p>
            <div className="par-brand__frame">
              <CoBrandHeader
                app={say('partner.brand.preview.app', locale)}
                firm={{ name: firm.name, logo: shown }}
                locale={locale}
              />
            </div>
          </div>
          <div className="iv-vstack par-brand__place">
            <p className="iv-t-footnote iv-muted">{say('partner.brand.preview.doc', locale)}</p>
            <div className="par-brand__narrow">
              <PagePreview
                label={say('partner.brand.preview.doc.label', locale)}
                firm={{ name: firm.name, logo: shown }}
                foot={say('partner.brand.preview.doc.foot', locale)}
                locale={locale}
              >
                <p className="iv-pagepreview__title">
                  {say('partner.brand.preview.doc.title', locale)}
                </p>
                <p>{say('partner.brand.preview.doc.by', locale)}</p>
              </PagePreview>
            </div>
          </div>
          {example && (
            <div className="iv-vstack par-brand__place">
              <p className="iv-t-footnote iv-muted">{say('partner.brand.preview.card', locale)}</p>
              {/* A picture of the card: its buttons are shown, never reached. */}
              <div className="par-brand__narrow" inert>
                <AdviserCard
                  name={example.name}
                  title={title}
                  firm={firm.name}
                  color={cardColor}
                  actions={
                    <>
                      <Button variant="secondary" size="sm" icon="mail">
                        {say('partner.brand.preview.card.mail', locale)}
                      </Button>
                      <Button variant="secondary" size="sm" icon="call">
                        {say('partner.brand.preview.card.call', locale)}
                      </Button>
                      <Button variant="tertiary" size="sm">
                        {say('partner.brand.preview.card.meet', locale)}
                      </Button>
                    </>
                  }
                  locale={locale}
                />
              </div>
              <p className="iv-t-footnote iv-muted">
                {say('partner.brand.preview.example', locale, { name: example.name })}
              </p>
            </div>
          )}
        </section>
      </div>
      <div className="par-brand__actions">
        <ButtonLink variant="tertiary" href="/cabinet" as={NextLink}>
          {say('partner.brand.cancel', locale)}
        </ButtonLink>
        <Button variant="primary" onClick={save} busy={pending} disabled={typedWrong}>
          {say('partner.brand.save', locale)}
        </Button>
      </div>
      {toast && (
        <Toasts>
          <Toast
            icon={toast.ok ? 'check-circle' : 'error'}
            onClose={() => setToast(null)}
            locale={locale}
          >
            {toast.ok
              ? say('partner.brand.saved', locale)
              : failedText(toast.status, say('partner.brand.save_failed', locale), locale)}
          </Toast>
        </Toasts>
      )}
    </>
  )
}
