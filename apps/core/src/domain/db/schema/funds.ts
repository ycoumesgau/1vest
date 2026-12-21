import { sql } from 'drizzle-orm'
import {
  type AnyPgColumn,
  bigint,
  boolean,
  check,
  date,
  index,
  integer,
  jsonb,
  numeric,
  text,
  unique,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core'
import { app, createdAt, id, updatedAt } from './_schema'
import { document } from './documents'
import {
  feeBasis,
  feeKind,
  fundAssetClass,
  fundFrequency,
  fundStatus,
  fundType,
  holdingWeightBasis,
  operationType,
  transferKind,
} from './enums'
import { appUser, holder } from './parties'
import { subscription } from './subscriptions'

/** A text in both languages of the interface (foundations, section 14). */
export type Bilingual = { fr: string; en: string }

/** The sentences of a fund's pages (INV-30, INV-31), each in both languages or absent. */
export type FundTexts = {
  /** The card's sentence in the catalogue (INV-30). */
  card?: Bilingual
  /** The sentence under the fund's video (INV-31). */
  lead?: Bilingual
  /** The paragraph « Stratégie » (INV-31). */
  strategy?: Bilingual
}

/** The fields of a fund that may hold a demonstration example, on a simulated fund only. */
export const EXAMPLE_FIELDS = [
  'assetClass',
  'riskIndicator',
  'horizonYears',
  'lockUpYears',
  'liquidity',
  'texts',
] as const

/** SQL: a key of a jsonb object, when present, holds both languages, neither blank. */
const bilingualKey = (column: AnyPgColumn, key: string) => {
  const k = sql.raw(`'${key}'`)
  // coalesce: a missing key gives NULL, which a check would let through.
  return sql`(${column} -> ${k} IS NULL OR (
    coalesce(jsonb_typeof(${column} -> ${k} -> 'fr') = 'string' AND btrim(${column} -> ${k} ->> 'fr') <> '', false)
    AND coalesce(jsonb_typeof(${column} -> ${k} -> 'en') = 'string' AND btrim(${column} -> ${k} ->> 'en') <> '', false)))`
}

/** When a redemption window closes (BO-61 « Jour et heure de centralisation », #585). */
/**
 * The words of a class's document under each field of BO-61's « Qui peut souscrire » (D3 v163),
 * in the document's language: a quotation and its article, as read.
 */
export type EligibilityNotes = Partial<
  Record<
    | 'subscriberKinds'
    | 'professionalOnly'
    | 'minimum'
    | 'maximum'
    | 'minimumBasis'
    | 'conditionsWaivedFor'
    | 'noDistributionFee'
    | 'retrocessionKind'
    | 'holdingRoutes',
    string
  >
>

export type RedemptionCutOff = {
  /** The day of the period: its last business day, as VCE 3's rules give it. */
  day: 'last_business_day'
  /** `HH:MM`, in `timeZone`. */
  time: string
  timeZone: string
}

/**
 * A fund's liquidation as its half-year report prints it on page 1: amounts in cents, a rate in
 * basis points, dates as `YYYY-MM-DD`; `source` names the report and the page.
 */
export type FundLiquidation = {
  /** The report's date: what the values below describe. */
  asOf: string
  /**
   * The day the fund entered liquidation, and the day the AMF approved it; null when the report
   * prints no liquidation date (Qorval Patrimoine n°5's dates its pre-liquidation).
   */
  since: string | null
  regulatorApprovedOn: string | null
  /** The portfolio companies left to sell, and their estimated value. */
  companiesLeft: number
  estimatedValue: number
  /** Paid back to holders since inception, per unit of the report's class. */
  paidPerUnit: number
  /** The report says the amount is gross (« brut »). */
  paidGross: boolean
  /** The number of payments that make it. */
  payments: number
  netAssets: number
  /** The class's change since inception, payments included. */
  returnSinceOriginBp: number
  source: string
}

/** Real data from the published fund documents. */
export const fund = app.table(
  'fund',
  {
    id: id(),
    code: text('code').notNull(),
    name: text('name').notNull(),
    shortName: text('short_name').notNull(),
    legalForm: text('legal_form').notNull(),
    status: fundStatus('status').notNull(),
    /** Superseded by `texts.strategy` (issue 238); kept null until no portal reads it. */
    strategy: text('strategy'),
    sfdrArticle: integer('sfdr_article'),
    /** The summary risk indicator (SRI) of its key information document, 1 to 7. */
    riskIndicator: integer('risk_indicator'),
    /** Superseded by `lock_up_years` and the liquidity columns (issue 238); kept null. */
    lockUp: text('lock_up'),
    /** The recommended holding period (« Durée de placement recommandée »), in years. */
    horizonYears: integer('horizon_years'),
    /** « Durée de blocage »: no redemption for this many years after subscribing. */
    lockUpYears: integer('lock_up_years'),
    assetClass: fundAssetClass('asset_class'),
    texts: jsonb('texts').$type<FundTexts>(),
    valuationFrequency: fundFrequency('valuation_frequency'),
    /** How often a redemption window opens; null: no redemption before the fund's term. */
    redemptionFrequency: fundFrequency('redemption_frequency'),
    /** The limit of one redemption window, in basis points of the net assets. */
    redemptionCapBp: integer('redemption_cap_bp'),
    /** No redemption before this day (a fund's first years after its launch). */
    redemptionsFrom: date('redemptions_from'),
    /**
     * BO-61 « Jour et heure de centralisation » of a redemption window (#585): the day of the
     * period (`last_business_day`), the hour and its zone; null when the rules publish none.
     */
    redemptionCutOff: jsonb('redemption_cut_off').$type<RedemptionCutOff>(),
    /** « Préavis »: a request received in one period is centralised in the next (`previous_period`). */
    redemptionNotice: text('redemption_notice'),
    /** « Exécution »: at the NAV that follows the centralisation (`next_nav`). */
    redemptionExecution: text('redemption_execution'),
    /** « Délai de paiement »: the redemption is paid this many months at most after its NAV. */
    redemptionPaymentMonths: integer('redemption_payment_months'),
    /** Subscribed through an adviser only (VYO in D1): no draft from an investor session. */
    adviserOnly: boolean('adviser_only').notNull().default(false),
    /** The fields whose value is a demonstration example (`EXAMPLE_FIELDS`), simulated only. */
    exampleFields: text('example_fields').array().notNull().default(sql`'{}'::text[]`),
    depositary: text('depositary'),
    fundType: fundType('fund_type').notNull(),
    isEltif: boolean('is_eltif').notNull().default(false),
    /**
     * The day the regulator approved the fund as an ELTIF, as its rules print it (VFC 3: « Agréé par
     * l'AMF en tant que Fonds Européen d'Investissement à Long Terme (…) depuis le 10 avril 2025 »);
     * null when no document read gives it.
     */
    eltifSince: date('eltif_since', { mode: 'string' }),
    /**
     * The fund's rules allow transfer and purchase requests for units to be matched (ELTIF art.
     * 18(2) and 30(2)): the suitability statement then carries the written alert of D1 5.3.
     */
    unitMatchingAllowed: boolean('unit_matching_allowed').notNull().default(false),
    /** Days after signing during which a retail investor may cancel (ELTIF art. 30(7)). */
    withdrawalPeriodDays: integer('withdrawal_period_days'),
    dealingCalendar: jsonb('dealing_calendar').$type<Record<string, unknown>>(),
    taxOption: text('tax_option'),
    declarations: jsonb('declarations').$type<{ key: string; required: boolean }[]>(),
    domicile: text('domicile').notNull().default('FR'),
    /** Shown in the subscription catalogue; otherwise reporting only. */
    openForSubscription: boolean('open_for_subscription').notNull().default(false),
    /** The fund's place in the catalogue (INV-30, in D1's order), before those without one. */
    catalogueRank: integer('catalogue_rank'),
    /** The fund's video as 1vest publishes it on Vimeo (its public page), by its address. */
    videoUrl: text('video_url'),
    /** « Titre » of the video (BO-61), laid over the poster above the fund's name. */
    videoTitle: text('video_title'),
    /** « Image d'affiche » of the video (BO-61, #585): an image filed as the fund's document. */
    videoPosterDocumentId: uuid('video_poster_document_id').references(
      (): AnyPgColumn => document.id,
    ),
    /**
     * Where a fund in liquidation stands, as its latest half-year report prints it (PAR-41, D2
     * v139); null for any other fund, and for one whose report gives none.
     */
    liquidation: jsonb('liquidation').$type<FundLiquidation>(),
    /** Simulated or partly simulated data, flagged in the interface. */
    simulated: boolean('simulated').notNull().default(false),
    /**
     * Who may subscribe the fund at all, from its legal form (#615): an approved FCPR, FCPI or
     * FIP is open to retail investors (`retail`); an ELTIF under its article 30
     * (`eltif_retail`); an FPS, the SLPs among them, under RG AMF 423-27 (`professional_fps`);
     * a Luxembourg RAIF to well-informed investors (`well_informed_raif`). Null where the
     * documents read do not say.
     */
    investorAccess: text('investor_access'),
    source: text('source'),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex('fund_code_key').on(t.code),
    check(
      'fund_investor_access',
      sql`${t.investorAccess} IS NULL OR ${t.investorAccess} IN ('retail', 'eltif_retail', 'professional_fps', 'well_informed_raif')`,
    ),
    check('fund_sfdr_article', sql`${t.sfdrArticle} IS NULL OR ${t.sfdrArticle} IN (6, 8, 9)`),
    check(
      'fund_risk_indicator',
      sql`${t.riskIndicator} IS NULL OR ${t.riskIndicator} BETWEEN 1 AND 7`,
    ),
    check(
      'fund_years',
      sql`(${t.horizonYears} IS NULL OR ${t.horizonYears} > 0) AND (${t.lockUpYears} IS NULL OR ${t.lockUpYears} > 0)`,
    ),
    check(
      'fund_redemption_cap',
      sql`${t.redemptionCapBp} IS NULL OR (${t.redemptionCapBp} BETWEEN 1 AND 10000 AND ${t.redemptionFrequency} IS NOT NULL)`,
    ),
    check(
      'fund_texts',
      sql`${t.texts} IS NULL OR (jsonb_typeof(${t.texts}) = 'object'
        AND ${t.texts} - 'card' - 'lead' - 'strategy' = '{}'::jsonb
        AND ${bilingualKey(t.texts, 'card')} AND ${bilingualKey(t.texts, 'lead')} AND ${bilingualKey(t.texts, 'strategy')})`,
    ),
    // Only a fund in liquidation, or liquidated, says where its liquidation stands.
    check(
      'fund_liquidation',
      sql`${t.liquidation} IS NULL OR (jsonb_typeof(${t.liquidation}) = 'object' AND ${t.status} IN ('liquidation', 'liquidated'))`,
    ),
    // BO-61's redemption terms (#585): each from the frame's values, none without a frequency.
    check(
      'fund_redemption_terms',
      sql`(${t.redemptionCutOff} IS NULL OR (jsonb_typeof(${t.redemptionCutOff}) = 'object'
        AND ${t.redemptionCutOff} - 'day' - 'time' - 'timeZone' = '{}'::jsonb
        AND ${t.redemptionCutOff}->>'day' IN ('last_business_day')
        AND ${t.redemptionCutOff}->>'time' ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
        AND jsonb_typeof(${t.redemptionCutOff}->'timeZone') = 'string'))
        AND (${t.redemptionNotice} IS NULL OR ${t.redemptionNotice} IN ('previous_period'))
        AND (${t.redemptionExecution} IS NULL OR ${t.redemptionExecution} IN ('next_nav'))
        AND (${t.redemptionPaymentMonths} IS NULL OR ${t.redemptionPaymentMonths} BETWEEN 1 AND 12)
        AND (${t.redemptionFrequency} IS NOT NULL OR (${t.redemptionCutOff} IS NULL
          AND ${t.redemptionNotice} IS NULL AND ${t.redemptionExecution} IS NULL
          AND ${t.redemptionPaymentMonths} IS NULL))`,
    ),
    check(
      'fund_video_url',
      sql`${t.videoUrl} IS NULL OR ${t.videoUrl} ~ '^https://vimeo\\.com/[0-9]+$'`,
    ),
    // A published fund carries only what its documents publish (AGENTS.md rule 9).
    check(
      'fund_example_fields',
      sql`${t.exampleFields} <@ ARRAY[${sql.raw(EXAMPLE_FIELDS.map((f) => `'${f}'`).join(', '))}]::text[]
        AND (cardinality(${t.exampleFields}) = 0 OR ${t.simulated})`,
    ),
  ],
)

export const shareClass = app.table(
  'share_class',
  {
    id: id(),
    fundId: uuid('fund_id')
      .notNull()
      .references(() => fund.id),
    code: text('code').notNull(),
    isin: text('isin'),
    currency: text('currency').notNull().default('EUR'),
    /** Minor units (cents). */
    minimumAmount: bigint('minimum_amount', { mode: 'number' }),
    /**
     * The most a holder subscribes, on the minimum's basis (#654): VFO 3 A's « montant total de
     * souscription dans le Fonds compris entre dix mille (10.000) euros et deux cent quarante-neuf
     * mille neuf cent quatre-vingt-dix-neuf (249.999) euros ». Minor units; null, none.
     */
    maximumAmount: bigint('maximum_amount', { mode: 'number' }),
    /** Basis points. */
    entryFeeCapBp: integer('entry_fee_cap_bp'),
    entryFeeDirectBp: integer('entry_fee_direct_bp'),
    ongoingCostsBp: integer('ongoing_costs_bp'),
    /**
     * « Souscripteurs » (#615): who the fund's rules open the class to (« ont vocation à être
     * souscrites par »). A legal entity is a `legal_person`, and also an `insurer` or a
     * `financial_institution` when it is one; `management_team` is the carried-interest class.
     */
    subscriberKinds: text('subscriber_kinds')
      .array()
      .notNull()
      .default(sql`'{natural_person,legal_person}'::text[]`),
    /** Reserved to MiFID professional clients (CMF D. 533-11 and 12): VCE 3 C. */
    professionalOnly: boolean('professional_only').notNull().default(false),
    /**
     * « Modes de détention » the rules tie the class to (VCE 3 C: unit-linked contracts; L: a
     * bank's securities account). Empty: the rules tie it to none. The platform registers units
     * in pure registered form, so a class tied to routes without it takes no order here.
     */
    holdingRoutes: text('holding_routes').array().notNull().default(sql`'{}'::text[]`),
    /**
     * Units issued only « en cas de demande de remise en parts » to a policyholder of an insurer
     * holding the fund (VFO 3 D2, #619): never subscribed, so no order takes the class.
     */
    inKindOnly: boolean('in_kind_only').notNull().default(false),
    /** « Rétrocession au distributeur » as the rules set it (D: none; E: reduced); null unsaid. */
    retrocessionKind: text('retrocession_kind'),
    /**
     * Holder kinds the rules open the class to without its minimum and its distribution
     * condition (#654): VFC 3 E's « tout fonds d'investissement alternatif au sens de l'article
     * L. 214-24 du Code monétaire et financier » (`aif`), beside « tout investisseur prenant un
     * engagement de souscription initial d'au moins cinq cent mille d'euros (500.000 €) et
     * souscrivant […] ». Empty: none.
     */
    conditionsWaivedFor: text('conditions_waived_for').array().notNull().default(sql`'{}'::text[]`),
    /**
     * Subscribed « (i) sans distributeur ou (ii) via un réseau de distributeurs ne facturant pas
     * de frais de commercialisation » (VFC 3 E, #654): an advised order takes no entry fee.
     */
    noDistributionFee: boolean('no_distribution_fee').notNull().default(false),
    /**
     * What the minimum applies to (#616, D3 v163): `initial`, the holder's first subscription of
     * the class (VCE 3: « engagement de souscription initial »); `cumulated`, the total the
     * holder subscribed in the fund (D3 v163: « Total souscrit dans le fonds »); null, each
     * order, as long as the rules are not read.
     */
    minimumBasis: text('minimum_basis'),
    /**
     * « Minimum » in units, for a class its rules subscribe in a number of units (#615, #617;
     * D3 v163); whole units. Orders are in amounts: it is not checked on one (ADR
     * `2026-12-02-share-class-eligibility.md`).
     */
    minimumUnits: integer('minimum_units'),
    /**
     * « Source : article » of BO-61's « Qui peut souscrire » (D3 v163): the article the class's
     * eligibility is read from, or where the document is not one of the fund's, the document,
     * its edition and the article.
     */
    eligibilitySource: text('eligibility_source'),
    /** « Source : document » (D3 v163): the fund's rules or a KID, one of its documents. */
    eligibilityDocumentId: uuid('eligibility_document_id').references(
      (): AnyPgColumn => document.id,
    ),
    /**
     * What the document says, field by field, under each of « Qui peut souscrire »'s fields
     * (D3 v163: « « Tout investisseur », article 6.3. »), as read; a field the document does not
     * settle has none (`EligibilityNotes`).
     */
    eligibilityNotes: jsonb('eligibility_notes').$type<EligibilityNotes>(),
    /** Minor units. */
    nominal: bigint('nominal', { mode: 'number' }),
    /** Number of decimal places of a unit count for this class (« Divisibilité des parts »). */
    unitDecimals: integer('unit_decimals').notNull().default(3),
    /**
     * « Divisibilité des parts » (BO-61), with `unit_decimals`: the way a redemption by amount is
     * rounded to the class's units, as the fund's rules say (down to the lower thousandth on
     * VCE 3, foundations 6.6); null where the seed's documents say nothing.
     */
    redemptionRounding: text('redemption_rounding'),
    /** « Canaux ouverts » (BO-61): through an adviser, directly, or both. */
    channels: text('channels').array().notNull().default(sql`'{advised,direct}'::text[]`),
    /**
     * « Moyens de paiement » (BO-61) an order of this class may choose: the transfer always, since
     * above the debit threshold it is the only one (foundations, section 9); the debit or not.
     */
    paymentMethods: text('payment_methods')
      .array()
      .notNull()
      .default(sql`'{transfer,direct_debit}'::text[]`),
    /** « Délai de livraison »: units delivered within this many business days at most. */
    deliveryDays: integer('delivery_days'),
    /** A class added in BO-61 is a draft, seen in no portal, until it is published. */
    status: text('status').notNull().default('published'),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex('share_class_fund_code_key').on(t.fundId, t.code),
    uniqueIndex('share_class_isin_key').on(t.isin),
    // Target of the composite keys that keep a subscription or a document in one fund.
    unique('share_class_id_fund_key').on(t.id, t.fundId),
    check(
      'share_class_subscriber_kinds',
      sql`cardinality(${t.subscriberKinds}) > 0 AND ${t.subscriberKinds} <@ ARRAY['natural_person', 'legal_person', 'insurer', 'financial_institution', 'management_team']::text[]`,
    ),
    check(
      'share_class_holding_routes',
      sql`${t.holdingRoutes} <@ ARRAY['pure_registered', 'securities_account', 'unit_linked', 'lux_unit_linked', 'pea_pme']::text[]`,
    ),
    check(
      'share_class_retrocession_kind',
      sql`${t.retrocessionKind} IS NULL OR ${t.retrocessionKind} IN ('standard', 'reduced', 'none')`,
    ),
    check('share_class_minimum_units', sql`${t.minimumUnits} IS NULL OR ${t.minimumUnits} > 0`),
    check('share_class_maximum_amount', sql`${t.maximumAmount} IS NULL OR ${t.maximumAmount} > 0`),
    check(
      'share_class_conditions_waived_for',
      sql`${t.conditionsWaivedFor} <@ ARRAY['aif']::text[]`,
    ),
    check(
      'share_class_eligibility_notes',
      sql`${t.eligibilityNotes} IS NULL OR jsonb_typeof(${t.eligibilityNotes}) = 'object'`,
    ),
    check(
      'share_class_minimum_basis',
      sql`${t.minimumBasis} IS NULL OR ${t.minimumBasis} IN ('initial', 'cumulated')`,
    ),
    check('share_class_unit_decimals', sql`${t.unitDecimals} BETWEEN 0 AND 6`),
    check(
      'share_class_channels',
      sql`cardinality(${t.channels}) > 0 AND ${t.channels} <@ ARRAY['advised', 'direct']::text[]`,
    ),
    check(
      'share_class_payment_methods',
      sql`'transfer' = ANY(${t.paymentMethods}) AND ${t.paymentMethods} <@ ARRAY['transfer', 'direct_debit']::text[]`,
    ),
    check('share_class_delivery_days', sql`${t.deliveryDays} IS NULL OR ${t.deliveryDays} > 0`),
    check('share_class_status', sql`${t.status} IN ('draft', 'published')`),
    check(
      'share_class_redemption_rounding',
      sql`${t.redemptionRounding} IS NULL OR ${t.redemptionRounding} IN ('down', 'nearest', 'up')`,
    ),
  ],
)

export const nav = app.table(
  'nav',
  {
    id: id(),
    shareClassId: uuid('share_class_id')
      .notNull()
      .references(() => shareClass.id),
    date: date('date').notNull(),
    /** Price of one unit, as published (exact decimal). */
    value: numeric('value', { precision: 18, scale: 6 }).notNull(),
    source: text('source').notNull(),
    /** The document the value was read from, when one is joined (BO-62). */
    sourceDocumentId: uuid('source_document_id').references((): AnyPgColumn => document.id),
    /** Who entered it in BO-62; null for the seed's published values. */
    enteredBy: uuid('entered_by').references((): AnyPgColumn => appUser.id),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex('nav_share_class_date_key').on(t.shareClassId, t.date)],
)

/** Underlying companies or transactions of a fund, for the look-through view. */
export const fundHolding = app.table(
  'fund_holding',
  {
    id: id(),
    fundId: uuid('fund_id')
      .notNull()
      .references(() => fund.id),
    name: text('name').notNull(),
    /** Basis points, when published as a weight, of what `weightBasis` names. */
    weightBp: integer('weight_bp'),
    weightBasis: holdingWeightBasis('weight_basis'),
    /** Minor units, when published as an amount. */
    amount: bigint('amount', { mode: 'number' }),
    sector: text('sector'),
    country: text('country'),
    /**
     * The few words on the company's activity its fund's report prints, in French as published;
     * the English is a translation kept beside it (INV-31), absent while the machine translates
     * it or after it failed (D3 v151, 5: the English views show the French). Null for a
     * code-named line.
     */
    activity: jsonb('activity').$type<{ fr: string; en?: string }>(),
    /**
     * Whether a person wrote the English in BO-63: the machine no longer translates it again
     * (D3 v145, « refaite tant que vous ne la réécrivez pas »; #533). False for a translation.
     */
    activityEnByHand: boolean('activity_en_by_hand').notNull().default(false),
    asOf: date('as_of').notNull(),
    sourceDocumentId: uuid('source_document_id').references((): AnyPgColumn => document.id),
    sourcePage: integer('source_page'),
    /** The last page when the line reads across several (« p. 3-4 », D3 v152); null for one. */
    sourcePageLast: integer('source_page_last'),
    isCodeName: boolean('is_code_name').notNull().default(false),
    /** The line's rank in its report's table, from 1 (INV-31 shows the first ones; issue 238). */
    position: integer('position'),
    createdAt: createdAt(),
  },
  (t) => [
    // A line may hold neither a weight nor an amount: a report can name a company without either
    // (D3 v155, #521). A weight says what it is a share of: the bases do not add up.
    check('fund_holding_weight_basis', sql`(${t.weightBp} IS NULL) = (${t.weightBasis} IS NULL)`),
    // The French, and the English unless the machine has not given it yet; never on a code-named
    // line, whose code name alone is published. English absent is never a person's (#533).
    check(
      'fund_holding_activity',
      // coalesce: a missing key gives NULL, which a check would let through.
      sql`CASE WHEN ${t.activity} IS NULL THEN NOT ${t.activityEnByHand} ELSE NOT ${t.isCodeName}
        AND coalesce(jsonb_typeof(${t.activity} -> 'fr') = 'string' AND btrim(${t.activity} ->> 'fr') <> '', false)
        AND CASE WHEN ${t.activity} ? 'en'
          THEN coalesce(jsonb_typeof(${t.activity} -> 'en') = 'string' AND btrim(${t.activity} ->> 'en') <> '', false)
          ELSE NOT ${t.activityEnByHand} END END`,
    ),
    // A last page follows a first one (#485).
    check(
      'fund_holding_source_pages',
      sql`${t.sourcePageLast} IS NULL OR (${t.sourcePage} IS NOT NULL AND ${t.sourcePageLast} > ${t.sourcePage})`,
    ),
    index('fund_holding_fund_idx').on(t.fundId, t.asOf),
  ],
)

/**
 * One fee of a share class, as its fund's documents publish it (INV-31, « Frais de la part »):
 * `rate_bp` 0 is « Aucun »; a fee no document gives has no row. `example` is true only on a
 * simulated fund, for a value its documents do not give (issue 238).
 */
export const shareClassFee = app.table(
  'share_class_fee',
  {
    id: id(),
    shareClassId: uuid('share_class_id')
      .notNull()
      .references(() => shareClass.id),
    kind: feeKind('kind').notNull(),
    rateBp: integer('rate_bp').notNull(),
    basis: feeBasis('basis').notNull(),
    /** The yearly performance above which a performance fee is due, in basis points. */
    hurdleBp: integer('hurdle_bp'),
    perYear: boolean('per_year').notNull(),
    example: boolean('example').notNull().default(false),
    /** The fund document that publishes it; null for a fee read on the fund's public page. */
    sourceDocumentId: uuid('source_document_id').references((): AnyPgColumn => document.id),
    source: text('source').notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex('share_class_fee_class_kind_key').on(t.shareClassId, t.kind),
    check('share_class_fee_rate', sql`${t.rateBp} BETWEEN 0 AND 10000`),
    check(
      'share_class_fee_hurdle',
      sql`(${t.hurdleBp} IS NOT NULL) = (${t.basis} = 'performance_above_hurdle') AND (${t.hurdleBp} IS NULL OR ${t.hurdleBp} > 0)`,
    ),
  ],
)

/**
 * A fund's breakdown by sector, as its report prints it (INV-31, « Répartition par secteur »): the
 * label in French as published, the English a translation kept beside it, the weight rounded as
 * printed, and what it is a share of (issue 238).
 */
export const fundSector = app.table(
  'fund_sector',
  {
    id: id(),
    fundId: uuid('fund_id')
      .notNull()
      .references(() => fund.id),
    asOf: date('as_of').notNull(),
    label: jsonb('label').$type<Bilingual>().notNull(),
    weightBp: integer('weight_bp').notNull(),
    weightBasis: holdingWeightBasis('weight_basis').notNull(),
    /** The order the report prints the sectors in, from 1. */
    position: integer('position').notNull(),
    sourceDocumentId: uuid('source_document_id')
      .notNull()
      .references((): AnyPgColumn => document.id),
    sourcePage: integer('source_page'),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex('fund_sector_fund_date_position_key').on(t.fundId, t.asOf, t.position),
    check('fund_sector_weight', sql`${t.weightBp} BETWEEN 0 AND 10000`),
    check(
      'fund_sector_label',
      sql`coalesce(jsonb_typeof(${t.label} -> 'fr') = 'string' AND btrim(${t.label} ->> 'fr') <> '', false)
        AND coalesce(jsonb_typeof(${t.label} -> 'en') = 'string' AND btrim(${t.label} ->> 'en') <> '', false)`,
    ),
  ],
)

/** The ledger. Positions are derived from it. */
export const operation = app.table(
  'operation',
  {
    id: id(),
    holderId: uuid('holder_id')
      .notNull()
      .references(() => holder.id),
    shareClassId: uuid('share_class_id')
      .notNull()
      .references(() => shareClass.id),
    type: operationType('type').notNull(),
    /** Units in the smallest fraction of the class (units × 10^unit_decimals). */
    unitsScaled: bigint('units_scaled', { mode: 'number' }).notNull(),
    /** Minor units. */
    amount: bigint('amount', { mode: 'number' }).notNull(),
    currency: text('currency').notNull().default('EUR'),
    navValue: numeric('nav_value', { precision: 18, scale: 6 }),
    valueDate: date('value_date').notNull(),
    subscriptionId: uuid('subscription_id').references((): AnyPgColumn => subscription.id),
    /** A transfer's: how the units changed holder (BO-85). */
    transferKind: transferKind('transfer_kind'),
    /**
     * A transfer's other holder: the one who gave the units, on the receiving side's line, and
     * the one who received them, on the giving side's (its units negative).
     */
    counterpartyHolderId: uuid('counterparty_holder_id').references((): AnyPgColumn => holder.id),
    createdAt: createdAt(),
  },
  (t) => [
    index('operation_holder_idx').on(t.holderId, t.valueDate),
    check(
      'operation_transfer_parts',
      // Both or neither, on a transfer only, and never the line's own holder.
      sql`(${t.transferKind} IS NULL AND ${t.counterpartyHolderId} IS NULL) OR (${t.type} = 'transfer' AND ${t.transferKind} IS NOT NULL AND ${t.counterpartyHolderId} IS NOT NULL AND ${t.counterpartyHolderId} <> ${t.holderId})`,
    ),
  ],
)

/** Current holding of a holder in a share class, kept in step with the ledger. */
export const position = app.table(
  'position',
  {
    id: id(),
    holderId: uuid('holder_id')
      .notNull()
      .references(() => holder.id),
    shareClassId: uuid('share_class_id')
      .notNull()
      .references(() => shareClass.id),
    unitsScaled: bigint('units_scaled', { mode: 'number' }).notNull(),
    /** Minor units. */
    cost: bigint('cost', { mode: 'number' }).notNull(),
    updatedAt: updatedAt(),
  },
  (t) => [uniqueIndex('position_holder_share_class_key').on(t.holderId, t.shareClassId)],
)

/** Institutional closed-ended funds. */
export const commitment = app.table(
  'commitment',
  {
    id: id(),
    holderId: uuid('holder_id')
      .notNull()
      .references(() => holder.id),
    fundId: uuid('fund_id')
      .notNull()
      .references(() => fund.id),
    committedAmount: bigint('committed_amount', { mode: 'number' }).notNull(),
    calledAmount: bigint('called_amount', { mode: 'number' }).notNull().default(0),
    currency: text('currency').notNull().default('EUR'),
    subscriptionId: uuid('subscription_id').references((): AnyPgColumn => subscription.id),
    createdAt: createdAt(),
  },
  (t) => [check('commitment_called_not_above', sql`${t.calledAmount} <= ${t.committedAmount}`)],
)
