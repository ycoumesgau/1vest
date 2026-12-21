import NotFound from '../not-found'

/**
 * Where a refused download lands (`telecharger/[id]`): the space's « introuvable » page, drawn as
 * a page of its own so the redirect ends on an answer the browser shows, not on an error.
 */
export default function Missing() {
  return <NotFound />
}
