'use client'

import type { Locale } from '@1vest/i18n'
import {
  type ActionLeft,
  Button,
  DemoQr,
  Dialog,
  fill,
  Handover,
  JourneyShell,
  type JourneyStep,
  SaveState,
  Toast,
  Toasts,
} from '@1vest/ui'
import NextLink from 'next/link'
import { useRouter } from 'next/navigation'
import { createContext, type ReactNode, useState } from 'react'
import { editEntityCard } from '@/app/(espace)/entites/actions'
import { SpaceHead } from '@/components/space-head'
import type { SpaceView } from '@/lib/dossier-frame'

export type JourneyTexts = {
  railTitle: string
  railLabel: string
  later: string
  mobile: string
  next: string
  handoverTitle: string
  handoverBody: string
  close: string
}

/**
 * What a box of the step says to « Continuer » (INV-52, the concentration warning, D1 v177:
 * « Continuer » waits for « J'ai compris cet avertissement »): `held` locks it, `busy` while the
 * answer is being saved.
 */
export type NextHold = { held: boolean; busy?: boolean }
export const HoldNext = createContext<(hold: NextHold) => void>(() => undefined)

/** Opens « Continuer sur mobile » from inside a step (FileDrop's « Photo avec mon téléphone »). */
export const OpenHandover = createContext<() => void>(() => undefined)

/**
 * A step of the subscription journey (D1 INV-50 to INV-54, JourneyShell): the rail of the five
 * steps, « Reprendre plus tard » (everything is saved as it goes: back to the home), « Continuer
 * sur mobile » (the demonstration's code), and « Continuer » to the next step once it is free.
 */
export function Journey({
  steps,
  phases,
  title,
  back,
  saved,
  save,
  next,
  left,
  ended,
  foot = 'all',
  laterHref = '/',
  laterLabel,
  stepName,
  fields,
  children,
  texts,
  locale,
  space,
}: {
  /** The rail of a retail journey's steps; or, in an institutional tunnel, `phases`. */
  steps?: JourneyStep[]
  /** The PhaseBar and its WhoActs line, in place of the rail (investor PRD 10.1, D1 v236). */
  phases?: ReactNode
  title?: ReactNode
  /** The back link above the title (a section of the entity's file, back to it). */
  back?: ReactNode
  /** « 09:41 »: the time of the last record. */
  saved?: string
  /** In place of `saved`, a step that saves as it goes: what its save is doing (SaveState). */
  save?: ReactNode
  /**
   * Where « Continuer » leads; `blocked` while the step waits for a gesture; `onClick` in place
   * of the plain move, for a step that writes first; `held` while a box of the step, under
   * `HoldNext`, is not ticked, and `waitsFor`, that box's id, which the locked button names.
   */
  next?: {
    href: string
    blocked?: boolean
    held?: boolean
    waitsFor?: string
    label?: string
    onClick?: () => void
    busy?: boolean
    /** « Revenir à l'accueil » where the journey stops (D1 v209 `TestBloque`): secondary. */
    variant?: 'primary' | 'secondary'
    /** While `blocked`, the gesture it waits for (D0 v150 ActionCue): its cue and the reason. */
    cue?: { name: string; reason: string }
  }
  left?: ActionLeft
  /** The confirmation (INV-55): every step done, nothing left to resume. */
  ended?: boolean
  /**
   * What the foot keeps beside the main action: both (`all`), « Reprendre plus tard » alone
   * (`later`, D1 v209 `TestSecondEssai`), or nothing (`none`, `TestBloque`, `TestEltifRefuse`).
   */
  foot?: 'all' | 'later' | 'none'
  /**
   * Where « Reprendre plus tard » leads, the home by default; a section of the entity's file
   * names it « Revenir au dossier » and leads back to the file ((suite) v20 state 5).
   */
  laterHref?: string
  /** « Revenir aux fonds » in place of « Reprendre plus tard » (D1 (suite) v35, state 4 a). */
  laterLabel?: string
  /** What the phone's bar names in place of the step's label (D1 v215 « Dossier envoyé »). */
  stepName?: string
  /** A step to fill: the mention of its required fields under the title (D0 v156, RGAA 11.10). */
  fields?: 'required' | 'optional'
  children: ReactNode
  texts: JourneyTexts
  locale: Locale
  /**
   * An entity's file outside any order, in the space's shell (D1 (suite) v61, #1214): the title,
   * the back link and the save in the space's header; no « Continuer sur mobile »; from INV-71's
   * update, « Revenir à la mise à jour » alone.
   */
  space?: SpaceView | null
}) {
  const router = useRouter()
  const [handover, setHandover] = useState(false)
  const [hold, setHold] = useState<NextHold>({ held: next?.held ?? false })
  // The page's own answer wins when it changes (a refresh after `core` answered): the box may
  // have gone, and nothing would free « Continuer » then.
  const [given, setGiven] = useState(next?.held)
  if (next?.held !== given) {
    setGiven(next?.held)
    setHold({ held: next?.held ?? false })
  }
  const update = space?.update ?? null
  const edit = update?.save ?? null
  const [saving, setSaving] = useState(false)
  const [saveFailed, setSaveFailed] = useState(false)
  // A save that failed is said alone: no « Enregistré à … » beside it (D1 (suite) v67 5 b).
  const saveNode =
    edit && saveFailed
      ? undefined
      : (save ?? (saved ? <SaveState state="saved" time={saved} locale={locale} /> : undefined))
  // From the update: its way back, and « Enregistrer » once the card's change is open (v61 4 a);
  // nothing sent from here. The section's own answers left lock it first, in its words (4 c);
  // nothing changed, its reason (4 b); else what changed (4 a).
  const owes = !!left && left.left > 0
  const saveEdit = async () => {
    if (!edit) return
    setSaving(true)
    setSaveFailed(false)
    const done = await editEntityCard(edit.holderId, edit.card, 'save')
    if (done.ok) router.push(`${update?.href}?enregistre=${edit.card}`)
    else {
      setSaving(false)
      setSaveFailed(true)
      router.refresh()
    }
  }
  const shown: typeof next = edit
    ? { href: update?.href ?? '', label: edit.label, busy: saving, onClick: saveEdit }
    : update
      ? undefined
      : next
  // A change made and a piece still owed: « 1 changement, encore 1 pièce : … », the change first
  // (v67 6 b); the line whole at every width (6 a).
  const owedSay =
    owes && edit?.count && typeof left?.say === 'string'
      ? fill(edit.owing, {
          count: edit.count,
          owed: left.say.charAt(0).toLowerCase() + left.say.slice(1),
        })
      : null
  const shownLeft: ActionLeft | undefined = edit
    ? owes
      ? owedSay && left
        ? { ...left, say: owedSay }
        : left
      : {
          left: edit.blocked ? 1 : 0,
          nature: left?.nature ?? 'points',
          ...(edit.blocked ? { say: edit.say } : { doneSay: edit.say, plain: true }),
        }
    : update
      ? undefined
      : left
  return (
    <HoldNext.Provider value={setHold}>
      <OpenHandover.Provider value={() => setHandover(true)}>
        {space && <SpaceHead head={space.head} save={saveNode} />}
        <JourneyShell
          {...(phases
            ? { phases }
            : { railTitle: texts.railTitle, railLabel: texts.railLabel, steps: steps ?? [] })}
          title={space ? undefined : title}
          fields={fields}
          back={space ? undefined : back}
          heading="h1"
          stepName={stepName}
          save={space ? undefined : saveNode}
          later={
            update
              ? { label: update.label, onClick: () => router.push(update.href) }
              : ended || foot === 'none'
                ? undefined
                : {
                    label: laterLabel ?? space?.later ?? texts.later,
                    onClick: () => router.push(laterHref),
                  }
          }
          mobile={
            ended || foot !== 'all' || space
              ? undefined
              : { label: texts.mobile, onClick: () => setHandover(true) }
          }
          next={
            shown && {
              label: shown.label ?? texts.next,
              disabled: shown.blocked || hold.held,
              busy: shown.busy || hold.busy,
              describedBy: hold.held && !shown.blocked ? shown.waitsFor : undefined,
              variant: shown.variant,
              // A box under `HoldNext` holds it for its own reason: the cue is the gesture's.
              cue: hold.held && !shown.blocked ? undefined : shown.cue,
              onClick: shown.onClick ?? (() => router.push(shown.href)),
            }
          }
          left={shownLeft}
          linkAs={NextLink}
          locale={locale}
        >
          {children}
          {saveFailed && edit && (
            // The kit's error toast, « Réessayer » repeating the save (v67 5 b, v43's rule).
            <Toasts>
              <Toast
                icon="error"
                urgent
                action={{ label: edit.retry, onClick: () => void saveEdit() }}
                onClose={() => setSaveFailed(false)}
                locale={locale}
              >
                {edit.failed}
              </Toast>
            </Toasts>
          )}
        </JourneyShell>
        <Dialog
          open={handover}
          onClose={() => setHandover(false)}
          title={texts.mobile}
          actions={
            <Button variant="primary" onClick={() => setHandover(false)}>
              {texts.close}
            </Button>
          }
          locale={locale}
        >
          <Handover title={texts.handoverTitle} qr={<DemoQr seed="journey" locale={locale} />}>
            {texts.handoverBody}
          </Handover>
        </Dialog>
      </OpenHandover.Provider>
    </HoldNext.Provider>
  )
}
