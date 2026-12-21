/**
 * The presentation video's player (PRD 4.3): Vimeo's, as the funds' videos
 * (`docs/adr/2026-11-30-fund-facts.md`), with `dnt=1` so that the player keeps no audience
 * measurement. Anything but a Vimeo address over https hides the video.
 */
export function playerOf(url: string): string | null {
  try {
    const at = new URL(url.trim())
    if (at.protocol !== 'https:') return null
    let id: string | undefined
    let hash: string | undefined
    if (at.hostname === 'player.vimeo.com') {
      id = /^\/video\/(\d+)$/.exec(at.pathname)?.[1]
      hash = at.searchParams.get('h') ?? undefined
    } else if (at.hostname === 'vimeo.com' || at.hostname === 'www.vimeo.com') {
      const parts = /^\/(\d+)(?:\/([0-9a-f]+))?$/.exec(at.pathname)
      id = parts?.[1]
      hash = parts?.[2]
    }
    if (!id) return null
    const query = new URLSearchParams()
    if (hash && /^[0-9a-f]+$/.test(hash)) query.set('h', hash)
    query.set('dnt', '1')
    return `https://player.vimeo.com/video/${id}?${query}`
  } catch {
    return null
  }
}
