import type { CompanyFile, CompanyPeople } from './company-core'
import type { Holder } from './core'

/**
 * Whether a client's company is served under this client's name (PAR-22-societe, #1245): a
 * company the client's firm follows, whose people include the client. Core decides each read
 * of the company; this ties the client of the address to it. People not read: refused.
 */
export function mayServe(
  client: Pick<Holder, 'type' | 'adviserFirmId' | 'personId'> | null,
  company: Pick<Holder, 'type' | 'adviserFirmId'> | null,
  people: Pick<CompanyPeople, 'persons'> | null,
): boolean {
  if (client?.type !== 'person' || !client.personId || !client.adviserFirmId) return false
  if (!company || company.type === 'person') return false
  if (company.adviserFirmId !== client.adviserFirmId) return false
  return Boolean(people?.persons.some((p) => p.id === client.personId))
}

/**
 * A step opened under the company itself (D2 v219 3): « Corriger » from the household that holds
 * a company whose signer is none of the firm's clients. In update mode only (`retour`), on a
 * company of a firm in one of its households; core decides the rest, as for any step.
 */
export function mayServeFromHousehold(
  context: Pick<Holder, 'id'> | null,
  company: Pick<Holder, 'id' | 'type' | 'adviserFirmId' | 'householdId'> | null,
  update: string | null,
): boolean {
  if (!update || !context || !company || context.id !== company.id) return false
  return company.type === 'legal_entity' && Boolean(company.adviserFirmId && company.householdId)
}

/** The file's statuses in which core takes the firm's pieces and its sending (`entity-file`). */
const OPEN = ['draft', 'info_requested']

/**
 * Whether the adviser may still fill and send the file: their right (`canFill`) and a status
 * core still takes. Sent and signed, or with 1vest, it is said before any click.
 */
export const fileOpen = (file: Pick<CompanyFile, 'canFill' | 'status'>) =>
  file.canFill && OPEN.includes(file.status ?? '')

/** A file whose items were never made (`open` failed after the company was added). */
export const neverOpened = (file: Pick<CompanyFile, 'sections'>) =>
  file.sections.every((s) => s.items.length === 0)
