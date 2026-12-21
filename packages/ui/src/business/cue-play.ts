/**
 * ActionCue's moves (D0 v150), apart from its component: the ripple played, the cue found by its
 * name, a locked « Continuer » pointing at its target. Called from a client's handler or effect.
 */
export const CUE_MS = 2400
export const CUE_ONCE_MS = 1200

/** The ripple, played once on a cue; a cue already playing is left alone. */
export function playCue(cue: Element | null | undefined) {
  if (!cue || cue.classList.contains('is-playing')) return false
  // Under reduced motion the fixed ring is held for the signal's 2.4 s, the freed « Continuer »'s
  // too (D0 v150: « anneau fixe … tenu 2,4 s »).
  const still = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false
  const once = cue.classList.contains('iv-cue--once') && !still
  cue.classList.add('is-playing')
  window.setTimeout(() => cue.classList.remove('is-playing'), once ? CUE_ONCE_MS : CUE_MS)
  return true
}

/** The cue of that name on the page, the first in reading order. */
export function cueOf(name: string, root: ParentNode = document) {
  return root.querySelector(`[data-cue="${CSS.escape(name)}"]`)
}

/**
 * A click on the locked « Continuer »: the target scrolled to the centre (at once under reduced
 * motion), the focus on it, then the ripple. A gesture in a folded panel is unfolded first.
 */
export function pointToCue(name: string) {
  const cue = cueOf(name)
  if (!cue) return false
  const details = cue.closest('details')
  if (details && !details.open) details.open = true
  const target = cue.querySelector<HTMLElement>('button, a[href], input, [tabindex]')
  const still = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? true
  ;(target ?? (cue as HTMLElement)).scrollIntoView?.({
    block: 'center',
    behavior: still ? 'auto' : 'smooth',
  })
  target?.focus({ preventScroll: true })
  return playCue(cue)
}
