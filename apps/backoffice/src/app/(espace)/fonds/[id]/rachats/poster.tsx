'use client'

import { sendToCore, type Uploaded } from '@1vest/portal/upload'
import { Icon } from '@1vest/ui'
import { useEffect, useRef, useState } from 'react'
import { fileFundDocument, prepareFundDocument } from '../actions'

/** The poster the fund shows, as the page read it (`funds/{id}/office`). */
export type ShownPoster = { documentId: string; title: string; meta: string } | null

/** The size of an image the browser chose, in pixels; null when it cannot be read. */
async function sizeOf(file: File): Promise<{ width: number; height: number } | null> {
  try {
    const image = await createImageBitmap(file)
    const size = { width: image.width, height: image.height }
    image.close()
    return size
  } catch {
    return null
  }
}

/**
 * « Image d'affiche » (D3 v145 `BO-61-rachats-video`): the poster the fund's video shows before
 * it is played, its file, size and filing; « Remplacer » sends an image from the browser to
 * `core`'s signed URL, `core` files it as the fund's `video_poster` (#585), and the form carries
 * its id (`poster`), saved with « Enregistrer les changements ».
 */
export function PosterField({
  fundId,
  poster,
  disabled,
  locale,
  words,
}: {
  fundId: string
  poster: ShownPoster
  disabled: boolean
  locale: 'fr' | 'en'
  words: {
    label: string
    help: string
    replace: string
    add: string
    size: string
    mine: string
    mineNoSize: string
    sending: string
    failed: string
    cap: string
  }
}) {
  const input = useRef<HTMLInputElement>(null)
  const hidden = useRef<HTMLInputElement>(null)
  const sent = useRef<{ file: File; uploaded: Uploaded } | null>(null)
  const [chosen, setChosen] = useState<{ id: string; title: string; meta: string } | null>(null)
  const [state, setState] = useState<'idle' | 'sending' | 'failed' | 'cap'>('idle')
  const shown = chosen ?? poster
  // The form's « Enregistrer les changements » opens once the poster differs from the page's.
  useEffect(() => {
    if (chosen) hidden.current?.form?.dispatchEvent(new Event('change', { bubbles: true }))
  }, [chosen])
  const choose = async (file: File | undefined) => {
    if (!file) return
    setState('sending')
    const size = await sizeOf(file)
    const uploaded = await sendToCore(file, fundId, prepareFundDocument, sent)
    if ('error' in uploaded) {
      setState(uploaded.error === 'daily_cap' ? 'cap' : 'failed')
      return
    }
    const filed = await fileFundDocument(fundId, uploaded, 'video_poster').catch(() => null)
    sent.current = null
    if (!filed || 'error' in filed) {
      setState('failed')
      return
    }
    const n = new Intl.NumberFormat(locale === 'en' ? 'en-GB' : 'fr-FR')
    setState('idle')
    setChosen({
      id: filed.id,
      title: filed.title,
      meta: size
        ? words.mine.replace(
            '{{size}}',
            words.size
              .replace('{{width}}', n.format(size.width))
              .replace('{{height}}', n.format(size.height)),
          )
        : words.mineNoSize,
    })
  }
  return (
    <div className="iv-field iv-fieldgrid__wide">
      <span className="iv-field__label" id="bo61v-affiche">
        {words.label}
      </span>
      <input
        ref={hidden}
        type="hidden"
        name="poster"
        value={chosen?.id ?? poster?.documentId ?? ''}
      />
      <input
        ref={input}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        hidden
        onChange={(event) => {
          void choose(event.target.files?.[0])
          event.target.value = ''
        }}
      />
      {shown ? (
        // biome-ignore lint/a11y/useSemanticElements: the canvas's row of a field is a div, named by the field's label
        <div className="iv-docrow" role="group" aria-labelledby="bo61v-affiche">
          <span className="iv-docrow__icon">
            <Icon name="document" />
          </span>
          <span className="iv-docrow__text">
            <span className="iv-docrow__title">{shown.title}</span>
            <span className="iv-docrow__meta">{shown.meta}</span>
          </span>
          <button
            type="button"
            className="iv-button iv-button--secondary iv-button--sm"
            aria-busy={state === 'sending' || undefined}
            disabled={disabled}
            onClick={() => {
              if (state !== 'sending') input.current?.click()
            }}
          >
            {words.replace}
          </button>
        </div>
      ) : (
        <button
          type="button"
          className="iv-button iv-button--secondary iv-button--sm bo-start"
          aria-busy={state === 'sending' || undefined}
          aria-describedby="bo61v-affiche"
          disabled={disabled}
          onClick={() => {
            if (state !== 'sending') input.current?.click()
          }}
        >
          <Icon name="upload" size="sm" />
          {words.add}
        </button>
      )}
      {state !== 'idle' ? (
        <p className="iv-field__help" role={state === 'sending' ? 'status' : 'alert'}>
          {state === 'sending' ? words.sending : state === 'cap' ? words.cap : words.failed}
        </p>
      ) : (
        <span className="iv-field__help">{words.help}</span>
      )}
    </div>
  )
}
