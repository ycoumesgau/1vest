'use client'

import {
  type KeyboardEvent,
  type PointerEvent,
  type RefObject,
  useEffect,
  useId,
  useRef,
  useState,
} from 'react'
import { Button } from '../app/actions'
import { BottomSheet } from '../app/feedback'
import { cx, fill, Icon, tx, type WithLocale } from '../core'
import { adjustFirmColor, FIRM_TEXT, type Hsv, hexToHsv, hsvToHex, isHexColor } from '../firmcolor'
import { dialogSheetMedia } from '../helpers'
import { useMedia } from '../layer'

const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n))

/** The step a key moves a slider by: 1, 10 with Shift; Home and End go to the edges. */
function moved(key: string, shift: boolean, value: number, max: number): number | undefined {
  const step = shift ? 10 : 1
  if (key === 'Home') return 0
  if (key === 'End') return max
  if (key === 'ArrowRight' || key === 'ArrowUp') return clamp(value + step, 0, max)
  if (key === 'ArrowLeft' || key === 'ArrowDown') return clamp(value - step, 0, max)
  return undefined
}

/** The part of an element a pointer is at, 0 to 1 on each axis. */
function at(event: PointerEvent<HTMLElement>, element: HTMLElement) {
  const box = element.getBoundingClientRect()
  return {
    x: box.width ? clamp((event.clientX - box.left) / box.width, 0, 1) : 0,
    y: box.height ? clamp((event.clientY - box.top) / box.height, 0, 1) : 0,
  }
}

/**
 * ColorPicker (D0 v162-v163, `.iv-colorpick`, #1242): ColorField's picker, never the browser's.
 * The area moves saturation along its width and brightness along its height on the hue below it;
 * the code follows, and a complete code typed moves them back (an incomplete one changes
 * nothing). The preview is the firm's band in the colour that will be used: when the band's text
 * would not reach 4.5:1, `__fix` says so and pairs « Votre choix » with « Couleur utilisée »; a
 * colour is never refused. The site's colours, when the site gave some, are pressed buttons.
 * « Valider la couleur » gives the code; Escape, a click outside and « Annuler » give nothing.
 * Non-modal and 320 px under the field on a desk; a BottomSheet « Couleur d'accent » under 600 px.
 */
export function ColorPicker({
  id: givenId,
  value,
  siteColors = [],
  firm,
  onCancel,
  onValidate,
  anchor,
  locale,
}: {
  id?: string
  /** The field's colour when it opens; empty or not `#rrggbb`, 1vest's ink to start from. */
  value: string
  /** The colours read from the firm's site, `#rrggbb`; none, no block. */
  siteColors?: string[]
  /** The name on the band of the preview (« Hélianthe Patrimoine »). */
  firm: string
  onCancel: () => void
  onValidate: (hex: string) => void
  /** The field the picker hangs from: a click inside it is not a click outside. */
  anchor?: RefObject<HTMLElement | null>
} & WithLocale) {
  const autoId = useId()
  const id = givenId ?? autoId
  const phone = useMedia(dialogSheetMedia)
  const start = isHexColor(value) ? value.trim().toLowerCase() : FIRM_TEXT.navy
  const [hsv, setHsv] = useState<Hsv>(() => hexToHsv(start))
  // A colour given whole (the field's, a code typed, a site's) is kept as given: the sliders'
  // whole degrees and percents would round it. A slider moved gives its own.
  const [exact, setExact] = useState<string | null>(start)
  const [code, setCode] = useState(start.toUpperCase())
  const [focus, setFocus] = useState<'area' | 'hue' | null>(null)
  const box = useRef<HTMLDivElement>(null)
  const area = useRef<HTMLDivElement>(null)
  const hue = useRef<HTMLDivElement>(null)
  const hex = exact ?? hsvToHex(hsv)
  const used = adjustFirmColor(hex)
  const sites = siteColors.filter(isHexColor).map((c) => c.toLowerCase())

  const set = (next: Hsv) => {
    setHsv(next)
    setExact(null)
    setCode(hsvToHex(next).toUpperCase())
  }
  const take = (given: string) => {
    setHsv(hexToHsv(given))
    setExact(given.toLowerCase())
    setCode(given.toUpperCase())
  }

  // On a desk the dialog is non-modal: Escape or a click outside closes it, without change.
  const cancel = useRef(onCancel)
  cancel.current = onCancel
  useEffect(() => {
    if (phone) return
    const outside = (event: MouseEvent) => {
      const target = event.target as Node
      if (box.current?.contains(target) || anchor?.current?.contains(target)) return
      cancel.current()
    }
    document.addEventListener('mousedown', outside)
    return () => document.removeEventListener('mousedown', outside)
  }, [phone, anchor])
  useEffect(() => {
    box.current?.querySelector<HTMLElement>('.iv-colorpick__thumb')?.focus()
  }, [])

  const onEscape = (event: KeyboardEvent) => {
    if (phone || event.key !== 'Escape') return
    event.stopPropagation()
    onCancel()
  }

  const dragArea = (event: PointerEvent<HTMLDivElement>) => {
    if (!area.current || (event.type === 'pointermove' && event.buttons !== 1)) return
    if (event.type === 'pointerdown') area.current.setPointerCapture?.(event.pointerId)
    const p = at(event, area.current)
    set({ h: hsv.h, s: Math.round(p.x * 100), v: Math.round((1 - p.y) * 100) })
  }
  const dragHue = (event: PointerEvent<HTMLDivElement>) => {
    if (!hue.current || (event.type === 'pointermove' && event.buttons !== 1)) return
    if (event.type === 'pointerdown') hue.current.setPointerCapture?.(event.pointerId)
    set({ ...hsv, h: Math.round(at(event, hue.current).x * 360) })
  }
  const keyArea = (event: KeyboardEvent<HTMLSpanElement>) => {
    const horizontal = event.key === 'ArrowLeft' || event.key === 'ArrowRight'
    const vertical = event.key === 'ArrowUp' || event.key === 'ArrowDown'
    if (horizontal || event.key === 'Home' || event.key === 'End') {
      // Home and End: the edges of the width, saturation 0 or 100.
      const s = moved(event.key, event.shiftKey, hsv.s, 100)
      if (s === undefined) return
      event.preventDefault()
      set({ ...hsv, s })
    } else if (vertical) {
      const v = moved(event.key, event.shiftKey, hsv.v, 100)
      if (v === undefined) return
      event.preventDefault()
      set({ ...hsv, v })
    }
  }
  const keyHue = (event: KeyboardEvent<HTMLSpanElement>) => {
    const h = moved(event.key, event.shiftKey, hsv.h, 360)
    if (h === undefined) return
    event.preventDefault()
    set({ ...hsv, h })
  }
  const typed = (text: string) => {
    setCode(text)
    const v = text.trim()
    const full = v.startsWith('#') ? v : `#${v}`
    if (isHexColor(full)) {
      setHsv(hexToHsv(full))
      setExact(full.toLowerCase())
    }
  }

  const content = (
    <>
      {/* biome-ignore lint/a11y/noStaticElementInteractions: the thumb inside is the slider; the area takes the pointer as a larger target */}
      <div
        ref={area}
        className="iv-colorpick__area"
        style={{ ['--iv-cp-hue' as string]: hsv.h }}
        onPointerDown={dragArea}
        onPointerMove={dragArea}
      >
        {/* biome-ignore lint/a11y/useSemanticElements: a two-axis slider has no native element (D0 v162) */}
        <span
          className="iv-colorpick__thumb"
          role="slider"
          tabIndex={0}
          aria-label={tx('ui.color.area', locale)}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={hsv.s}
          aria-valuetext={fill(tx('ui.color.area.value', locale), { s: hsv.s, v: hsv.v })}
          aria-describedby={focus === 'area' ? `${id}-k` : undefined}
          style={{ left: `${hsv.s}%`, top: `${100 - hsv.v}%`, background: hex }}
          onKeyDown={keyArea}
          onFocus={() => setFocus('area')}
          onBlur={() => setFocus(null)}
        />
      </div>
      {/* biome-ignore lint/a11y/noStaticElementInteractions: the thumb inside is the slider; the bar takes the pointer as a larger target */}
      <div ref={hue} className="iv-colorpick__hue" onPointerDown={dragHue} onPointerMove={dragHue}>
        <span
          className="iv-colorpick__huethumb"
          role="slider"
          tabIndex={0}
          aria-label={tx('ui.color.hue', locale)}
          aria-valuemin={0}
          aria-valuemax={360}
          aria-valuenow={hsv.h}
          aria-valuetext={fill(tx('ui.color.hue.value', locale), { h: hsv.h })}
          aria-describedby={focus === 'hue' ? `${id}-k` : undefined}
          style={{ left: `${((hsv.h / 360) * 100).toFixed(1)}%` }}
          onKeyDown={keyHue}
          onFocus={() => setFocus('hue')}
          onBlur={() => setFocus(null)}
        />
      </div>
      {focus && (
        <p className="iv-colorpick__keys" id={`${id}-k`}>
          {tx('ui.color.keys', locale)}
        </p>
      )}
      <div className="iv-colorpick__row">
        <div className="iv-field iv-colorpick__hex">
          <label className="iv-field__label" htmlFor={`${id}-x`}>
            {tx('ui.color.code', locale)}
          </label>
          <div className="iv-input">
            <input
              id={`${id}-x`}
              type="text"
              value={code}
              maxLength={7}
              spellCheck={false}
              autoComplete="off"
              onChange={(event) => typed(event.target.value)}
            />
          </div>
        </div>
        <div
          className="iv-colorpick__preview"
          style={used ? { background: used.color, color: FIRM_TEXT[used.on] } : undefined}
          aria-hidden="true"
        >
          <span>{firm}</span>
          <small>{tx('ui.color.band', locale)}</small>
        </div>
      </div>
      {sites.length > 0 && (
        <div>
          <p className="iv-colorpick__label" id={`${id}-s`}>
            {tx('ui.color.sites', locale)}
          </p>
          {/* biome-ignore lint/a11y/useSemanticElements: D0 v162 draws the site's colours as a named group of pressed buttons */}
          <div className="iv-colorpick__chips" role="group" aria-labelledby={`${id}-s`}>
            {sites.map((c) => (
              <button
                key={c}
                type="button"
                className={cx('iv-colorpick__chip', c === hex && 'is-on')}
                aria-pressed={c === hex}
                aria-label={c.toUpperCase()}
                style={{ background: c }}
                onClick={() => take(c)}
              />
            ))}
          </div>
        </div>
      )}
      {used?.adjusted && (
        <div className="iv-colorpick__fix" role="status">
          <p>{tx('ui.color.pick.fix', locale)}</p>
          <p className="iv-colorfield__pair">
            <span className="iv-colorfield__chip">
              <span className="iv-colorfield__swatch" style={{ background: used.original }} />
              <span>
                {used.original.toUpperCase()}
                <small>{tx('ui.color.choice', locale)}</small>
              </span>
            </span>
            <Icon name="arrow-forward" />
            <span className="iv-colorfield__chip">
              <span className="iv-colorfield__swatch" style={{ background: used.color }} />
              <span>
                {used.color.toUpperCase()}
                <small>{tx('ui.color.used', locale)}</small>
              </span>
            </span>
          </p>
        </div>
      )}
      <div className="iv-colorpick__acts">
        <Button variant="tertiary" size="sm" onClick={onCancel}>
          {tx('ui.cancel', locale)}
        </Button>
        <Button variant="primary" size="sm" onClick={() => onValidate(hex.toUpperCase())}>
          {tx('ui.color.validate', locale)}
        </Button>
      </div>
    </>
  )

  if (phone)
    return (
      <BottomSheet
        open
        onClose={onCancel}
        title={tx('ui.color.label', locale)}
        className="iv-colorpick iv-colorpick--sheet"
        locale={locale}
      >
        <div ref={box} id={`${id}-d`} style={{ display: 'contents' }}>
          {content}
        </div>
      </BottomSheet>
    )
  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: Escape closes the non-modal dialog from any of its controls
    <div
      ref={box}
      className="iv-colorpick"
      role="dialog"
      aria-labelledby={`${id}-t`}
      id={`${id}-d`}
      onKeyDown={onEscape}
    >
      <h2 id={`${id}-t`} className="iv-sr">
        {tx('ui.color.dialog', locale)}
      </h2>
      {content}
    </div>
  )
}
