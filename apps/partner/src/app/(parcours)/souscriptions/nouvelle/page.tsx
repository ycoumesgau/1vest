import { StartStep } from '../../../../components/start-step'

/** PAR-31 step 1 of a new order (D2 v115): `client` and `part` as PAR-20 and PAR-41 give them. */
export default async function NewSubscription({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>
}) {
  const query = await searchParams
  // Called, not rendered: the page is the step (and reads the same in a test).
  return StartStep({
    wanted: query.client ?? null,
    by: query.souscripteur ?? null,
    part: query.part ?? null,
    added: query.ajout === '1',
    sheet: query.fiche === '1',
  })
}
