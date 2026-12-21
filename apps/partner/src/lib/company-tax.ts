import type {
  CompanyTax,
  EntityKind,
  TaxAnswers,
  TaxQuestion,
  TaxStatus,
  YesNo,
} from './company-core'

/**
 * PAR-22 step 4 « Auto-certification fiscale » (D2 v198 `PAR-22-societe-etats` 3): the adviser
 * picks the status among three cards, where the investor answers INV-65's three questions. The
 * cards stand for the answers `core` keeps (`entity-tax-rules.ts`), so the client's form, its
 * fingerprint and its signature read the same answers, whoever gave them.
 */

/** The status three answers lead to, as `core`'s `statusOf`. */
export function statusOfQuestions(q: Partial<Record<TaxQuestion, YesNo | null>>): TaxStatus | null {
  if (q.financialInstitution === 'yes') return 'financial_institution'
  if (q.financialInstitution !== 'no' || !q.investmentIncome || !q.investmentAssets) return null
  return q.investmentIncome === 'yes' || q.investmentAssets === 'yes' ? 'passive_nfe' : 'active_nfe'
}

/**
 * The status a company's nature proposes when `core` proposes none (« Proposé pour une holding
 * patrimoniale », D2 v198): a holding lives on its investments, an operating or a listed company
 * on its trade, a regulated entity or a fund is a financial institution. The adviser confirms it.
 */
export function statusOfKind(kind: EntityKind | null): TaxStatus | null {
  switch (kind) {
    case 'holding':
      return 'passive_nfe'
    case 'operating':
    case 'listed':
      return 'active_nfe'
    case 'regulated':
    case 'investment_fund':
      return 'financial_institution'
    default:
      return null
  }
}

/** What proposes the status: `core`'s reading of the register and the accounts, else the nature. */
export type TaxProposal =
  | { from: 'accounts'; status: TaxStatus; year: number }
  | { from: 'kind'; status: TaxStatus; kind: EntityKind }
  | null

export function taxProposal(tax: CompanyTax, kind: EntityKind | null): TaxProposal {
  if ('answers' in tax.proposal) {
    const status = statusOfQuestions(tax.proposal.answers)
    if (status) return { from: 'accounts', status, year: tax.proposal.year }
  }
  const status = statusOfKind(kind)
  return status && kind ? { from: 'kind', status, kind } : null
}

/**
 * The answers a card stands for. A passive entity keeps the answers that already make it passive
 * (`core`'s proposal, or the client's), else « Oui » to both investment questions; the GIIN goes
 * with the financial institution only.
 */
export function answersForStatus(
  status: TaxStatus,
  tax: Pick<CompanyTax, 'answers' | 'proposal'>,
  giin: string,
): Pick<TaxAnswers, TaxQuestion | 'giin'> {
  if (status === 'financial_institution') {
    return { financialInstitution: 'yes', giin: giin.trim().toUpperCase() }
  }
  if (status === 'active_nfe') {
    return { financialInstitution: 'no', investmentIncome: 'no', investmentAssets: 'no' }
  }
  const proposed = 'answers' in tax.proposal ? tax.proposal.answers : null
  const kept = [tax.answers, proposed].find(
    (q): q is Record<TaxQuestion, YesNo> =>
      Boolean(q) && statusOfQuestions(q as Partial<Record<TaxQuestion, YesNo>>) === 'passive_nfe',
  )
  return {
    financialInstitution: 'no',
    investmentIncome: kept?.investmentIncome ?? 'yes',
    investmentAssets: kept?.investmentAssets ?? 'yes',
  }
}

/**
 * The whole answers a save sends (`core` replaces them whole): the residences, the controlling
 * persons and the signer kept as they stand, « Entité américaine ? » and the status's answers.
 */
export function taxAnswersToSave(
  tax: Pick<CompanyTax, 'answers' | 'proposal'>,
  input: { us: YesNo; status: TaxStatus; giin: string },
): TaxAnswers {
  const {
    financialInstitution: _f,
    investmentIncome: _i,
    investmentAssets: _a,
    giin: _g,
    ...kept
  } = tax.answers
  return { ...kept, us: input.us, ...answersForStatus(input.status, tax, input.giin) }
}

/** A GIIN as the IRS prints it, as `core`'s `validGiin`: `XXXXXX.XXXXX.XX.XXX`. */
export const validGiin = (raw: string) =>
  /^[0-9A-Z]{6}\.[0-9A-Z]{5}\.[0-9A-Z]{2}\.[0-9]{3}$/.test(raw.trim().toUpperCase())
