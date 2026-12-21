// The suitability statement of an ELTIF sold directly (D1, artboards `DocAdequation` and
// `DocAdequationEN`; texts of frames.md, section 5.4). The sentences of « Motifs » are built from
// the answers: the artboards give one wording per drawn case, the others follow their pattern.
// R1, R8 and R10 are the keys `ui.docpage.risk`, `ui.footer.legal` and `demo.banner`.
export const statementFr = {
  'statement.document_title': 'Déclaration d’adéquation, {{fund}}',
  'statement.title': 'Déclaration d’adéquation',
  'statement.subtitle':
    'Fonds européen d’investissement à long terme (ELTIF). Souscription directe, sans conseil en investissement.',
  'statement.issued': 'Établie le {{date}} à {{time}}',
  'statement.completed': ', complétée à {{time}}',
  'statement.completed_on': ', complétée le {{date}} à {{time}}',
  'statement.running': 'Déclaration d’adéquation\u00a0· {{investor}}\u00a0· {{fund}}',
  'statement.amount.millions': '{{n}}\u00a0M€',
  'statement.page': 'Page {{n}} sur {{total}}',
  'statement.civility.M.': 'Monsieur',
  'statement.civility.Mme': 'Madame',
  'statement.parties': 'Investisseur et fonds',
  'statement.investor': 'Investisseur',
  'statement.investor.born.m': 'né le {{date}}',
  'statement.investor.born.f': 'née le {{date}}',
  'statement.investor.born.x': 'né(e) le {{date}}',
  'statement.fund': 'Fonds',
  'statement.fund.class': '{{fund}}, part {{class}}.',
  'statement.fund.closed_ended':
    'Fonds fermé d’une durée de {{years}} ans, sans possibilité de sortie avant son terme.',
  'statement.fund.closed_ended.no_term': 'Fonds fermé, sans possibilité de sortie avant son terme.',
  'statement.fund.evergreen':
    'Fonds ouvert (evergreen), à conserver au moins {{years}} ans\u00a0: des rachats sont ensuite possibles à des dates fixées, limités et jamais garantis.',
  'statement.fund.evergreen.no_term':
    'Fonds ouvert (evergreen)\u00a0: des rachats sont possibles à des dates fixées, limités et jamais garantis.',
  'statement.operation': 'Opération envisagée',
  'statement.operation.text': 'Souscription de parts, en direct auprès de 1vest Asset Management.',
  'statement.assessed': 'Ce que nous avons évalué',
  'statement.assessed.text':
    'La réglementation demande à 1vest Asset Management de vérifier, avant toute souscription, que ce fonds est adapté à votre situation. Nous l’avons fait à partir des réponses que vous avez données le {{date}} et des informations de votre dossier d’investisseur. 1vest ne vous donne pas de conseil et ne vous recommande pas ce fonds.',
  'statement.result': 'Résultat',
  'statement.result.suitable': 'Ce fonds est adapté à votre situation',
  'statement.result.suitable.detail': 'Résultat valable jusqu’au {{date}}.',
  'statement.result.not_suitable': 'Ce fonds n’est pas considéré comme adapté à votre situation',
  'statement.result.not_suitable.detail.1':
    'Une de vos réponses ne correspond pas à ce fonds. Elle est signalée ci-dessous.',
  'statement.result.not_suitable.detail.2':
    'Deux de vos réponses ne correspondent pas à ce fonds. Elles sont signalées ci-dessous.',
  'statement.result.not_suitable.detail.3':
    'Trois de vos réponses ne correspondent pas à ce fonds. Elles sont signalées ci-dessous.',
  'statement.result.not_suitable.detail.4':
    'Quatre de vos réponses ne correspondent pas à ce fonds. Elles sont signalées ci-dessous.',
  'statement.alert.long_life':
    'La durée de vie de ce fonds dépasse dix ans. Il peut ne pas convenir à un investisseur qui ne peut pas maintenir un engagement aussi long et aussi peu liquide.',
  'statement.alert.unit_matching':
    'Le règlement du fonds prévoit la possibilité de rapprocher des demandes de cession et d’achat de parts. Cette possibilité ne garantit pas que vous pourrez céder vos parts ou en obtenir le rachat.',
  'statement.reasons': 'Motifs',
  'statement.reasons.knowledge': 'Connaissances',
  'statement.reasons.experience': 'Expérience',
  'statement.reasons.financial': 'Situation financière et capacité à supporter des pertes',
  'statement.reasons.objectives': 'Objectifs et durée',
  // #35 (D1 (suite) v35, states 5 a and 5 b): the fifth line, sustainability preferences.
  'statement.reasons.sustainability': 'Préférences en matière de durabilité',
  'statement.sustainability.none':
    'Vous n’avez pas exprimé de préférence en matière de durabilité\u00a0: ce critère ne limite pas le choix du fonds.',
  'statement.sustainability.wish.taxonomy':
    'Vous souhaitez au moins {{share}} d’activités durables sur le plan environnemental (taxonomie européenne).',
  'statement.sustainability.wish.sfdr':
    'Vous souhaitez au moins {{share}} d’investissements durables au sens du règlement SFDR.',
  'statement.sustainability.wish.pai':
    'Vous souhaitez que le fonds prenne en compte ses principales incidences négatives ({{topics}}).',
  'statement.sustainability.met.taxonomy': 'Ce fonds s’engage à en détenir au moins {{share}}.',
  'statement.sustainability.met.sfdr':
    'Ce fonds s’engage à en détenir au moins {{share}}{{source}}.',
  'statement.sustainability.met.pai': 'Ce fonds les prend en compte{{source}}.',
  'statement.sustainability.source': ' (informations précontractuelles du {{date}})',
  'statement.sustainability.not_considered': 'Ce fonds ne les prend pas en compte.',
  'statement.sustainability.unpublished':
    'Ce fonds ne publie pas encore d’engagement sur ce point.',
  'statement.sustainability.adapted':
    'Vous avez adapté vos préférences pour cette souscription le {{date}} à {{time}}.',
  'statement.sustainability.topic.climate': 'climat et environnement',
  'statement.sustainability.topic.social': 'questions sociales et de personnel, droits humains',
  'statement.sustainability.topic.anti_corruption': 'lutte contre la corruption',
  'statement.badge.matches': 'Correspond',
  'statement.badge.does_not_match': 'Ne correspond pas',
  'statement.knowledge.closed_ended':
    'Vos réponses montrent que vous savez comment fonctionne un fonds fermé\u00a0: le capital n’est pas garanti, on ne peut pas en sortir avant la fin, les frais réduisent le rendement.',
  'statement.knowledge.evergreen':
    'Vos réponses montrent que vous savez comment fonctionne un fonds ouvert\u00a0: le capital n’est pas garanti, un rachat peut être reporté ou réduit, les frais réduisent le rendement.',
  'statement.knowledge.gaps.closed_ended':
    'Vos réponses montrent que certains points du fonctionnement d’un fonds fermé vous sont encore peu familiers\u00a0: {{topics}}.',
  'statement.knowledge.gaps.evergreen':
    'Vos réponses montrent que certains points du fonctionnement d’un fonds ouvert vous sont encore peu familiers\u00a0: {{topics}}.',
  'statement.topic.K1.closed_ended': 'la sortie avant la fin du fonds',
  'statement.topic.K1.evergreen': 'l’exécution des rachats',
  'statement.topic.K2': 'la garantie du capital',
  'statement.topic.K3': 'la façon dont la valeur des parts est établie',
  'statement.topic.K4': 'l’effet des frais sur le rendement',
  'statement.topic.K5.closed_ended': 'le moment où l’argent investi revient',
  'statement.topic.K5.evergreen': 'la durée de blocage des parts',
  'statement.experience.held.unlisted_none':
    'Vous avez détenu {{products}} ces cinq dernières années, et n’avez réalisé aucun investissement non coté.',
  'statement.experience.held.unlisted_some':
    'Vous avez détenu {{products}} ces cinq dernières années, et réalisé {{count}} investissements non cotés.',
  'statement.experience.none.unlisted_none':
    'Vous n’avez détenu aucun placement financier ces cinq dernières années et n’avez réalisé aucun investissement non coté.',
  'statement.experience.none.unlisted_some':
    'Vous n’avez détenu aucun autre placement financier ces cinq dernières années, mais avez réalisé {{count}} investissements non cotés.',
  'statement.experience.count.1_2': '1 ou 2',
  'statement.experience.count.3_5': '3 à 5',
  'statement.experience.count.more_than_5': 'plus de 5',
  'statement.experience.finance':
    'Vous avez travaillé au moins un an dans la finance, ou suivi une formation en finance.',
  'statement.product.shares': 'des actions',
  'statement.product.bonds': 'des obligations',
  'statement.product.funds': 'des fonds',
  'statement.product.unit_linked_life_insurance': 'de l’assurance-vie en unités de compte',
  'statement.product.unlisted': 'des titres non cotés',
  'statement.product.real_estate_funds': 'des parts d’immobilier collectif',
  'statement.product.structured_products': 'des produits structurés',
  'statement.financial.income': 'Revenus annuels du foyer\u00a0: {{band}}.',
  'statement.financial.wealth': 'Patrimoine net\u00a0: {{band}}.',
  'statement.financial.wealth_and_assets':
    'Patrimoine net\u00a0: {{band}}, dont {{assets}} de placements financiers.',
  'statement.financial.assets': 'Placements financiers\u00a0: {{band}}.',
  'statement.band.range': 'de {{from}} à {{to}}',
  'statement.band.range.part': '{{from}} à {{to}}',
  'statement.band.under': 'moins de {{to}}',
  'statement.band.over': 'plus de {{from}}',
  'statement.loss.none':
    'Vous avez indiqué ne pouvoir supporter aucune perte sur ce placement, alors que le capital investi dans ce fonds n’est pas garanti.',
  'statement.loss.limited':
    'Vous avez indiqué pouvoir supporter une perte limitée sur ce placement.',
  'statement.loss.significant':
    'Vous avez indiqué pouvoir supporter une perte importante sur ce placement.',
  'statement.loss.total':
    'Vous avez indiqué pouvoir supporter la perte de la totalité de ce placement.',
  'statement.aim.preserve': 'Vous cherchez d’abord à préserver votre épargne.',
  'statement.aim.long_term_growth':
    'Vous cherchez d’abord à faire croître votre épargne à long terme.',
  'statement.aim.diversify': 'Vous cherchez d’abord à diversifier vos placements.',
  'statement.aim.regular_income': 'Vous cherchez d’abord à obtenir des revenus réguliers.',
  'statement.aim.no_distribution': 'Ce fonds n’a versé aucune distribution à ce jour.',
  'statement.term.closed_ended': ', soit environ {{years}} ans',
  'statement.term.evergreen': ' au moins {{years}} ans',
  'statement.stay.closed_ended.yes':
    'Vous avez indiqué pouvoir laisser cet argent investi jusqu’à la fin du fonds{{term}}, sans possibilité de sortie.',
  'statement.stay.closed_ended.no':
    'Vous avez indiqué ne pas pouvoir laisser cet argent investi jusqu’à la fin du fonds{{term}}, alors qu’aucune sortie n’est possible avant.',
  'statement.stay.closed_ended.not_sure':
    'Vous n’avez pas pu dire si vous pourrez laisser cet argent investi jusqu’à la fin du fonds{{term}}, sans possibilité de sortie.',
  'statement.stay.evergreen.yes':
    'Vous avez indiqué pouvoir laisser cet argent investi{{term}}, puis attendre si un rachat est reporté ou réduit.',
  'statement.stay.evergreen.no':
    'Vous avez indiqué ne pas pouvoir laisser cet argent investi{{term}}, ni attendre si un rachat est reporté ou réduit.',
  'statement.stay.evergreen.not_sure':
    'Vous n’avez pas pu dire si vous pourrez laisser cet argent investi{{term}}, puis attendre si un rachat est reporté ou réduit.',
  'statement.consent': 'Votre consentement',
  'statement.consent.text':
    'La réglementation vous permet de poursuivre si vous confirmez avoir compris les risques. Vous avez donné ce consentement\u00a0:',
  'statement.consent.quote':
    '« J’ai compris que ce fonds n’est pas considéré comme adapté à ma situation. Je comprends les risques et je souhaite poursuivre. »',
  'statement.consent.record.m':
    'Consentement donné par {{name}} le {{date}} à {{time}}, dans son espace investisseur.',
  'statement.consent.record.f':
    'Consentement donné par {{name}} le {{date}} à {{time}}, dans son espace investisseur.',
  'statement.consent.record.x':
    'Consentement donné par {{name}} le {{date}} à {{time}}, dans son espace investisseur.',
  'statement.note': 'À retenir',
  'statement.note.until':
    'Si votre situation change avant le {{date}}, signalez-le dans votre espace, rubrique « Mon dossier investisseur »\u00a0: l’évaluation sera refaite. Cette déclaration vous est remise avant votre souscription. Vous la retrouvez dans votre espace, rubrique « Mes documents ».',
  'statement.note.changes':
    'Si votre situation change, signalez-le dans votre espace, rubrique « Mon dossier investisseur »\u00a0: l’évaluation sera refaite. Cette déclaration vous est remise avant votre souscription. Vous la retrouvez dans votre espace, rubrique « Mes documents ».',
} as const

export const statementEn: Record<keyof typeof statementFr, string> = {
  'statement.document_title': 'Suitability statement, {{fund}}',
  'statement.title': 'Suitability statement',
  'statement.subtitle':
    'European long-term investment fund (ELTIF). Direct subscription, without investment advice.',
  'statement.issued': 'Issued on {{date}} at {{time}}',
  'statement.completed': ', completed at {{time}}',
  'statement.completed_on': ', completed on {{date}} at {{time}}',
  'statement.running': 'Suitability statement\u00a0· {{investor}}\u00a0· {{fund}}',
  'statement.amount.millions': '€{{n}}m',
  'statement.page': 'Page {{n}} of {{total}}',
  'statement.civility.M.': 'Mr',
  'statement.civility.Mme': 'Ms',
  'statement.parties': 'Investor and fund',
  'statement.investor': 'Investor',
  'statement.investor.born.m': 'born on {{date}}',
  'statement.investor.born.f': 'born on {{date}}',
  'statement.investor.born.x': 'born on {{date}}',
  'statement.fund': 'Fund',
  'statement.fund.class': '{{fund}}, {{class}} units.',
  'statement.fund.closed_ended':
    'Closed-ended fund with a life of {{years}} years and no exit before its term.',
  'statement.fund.closed_ended.no_term': 'Closed-ended fund with no exit before its term.',
  'statement.fund.evergreen':
    'Open-ended (evergreen) fund, to be held for at least {{years}} years: redemptions are then possible at set dates, limited and never guaranteed.',
  'statement.fund.evergreen.no_term':
    'Open-ended (evergreen) fund: redemptions are possible at set dates, limited and never guaranteed.',
  'statement.operation': 'Planned transaction',
  'statement.operation.text': 'Subscription to units, directly with 1vest Asset Management.',
  'statement.assessed': 'What we assessed',
  'statement.assessed.text':
    'Regulation requires 1vest Asset Management to check, before any subscription, that this fund is suitable for your situation. We did so from the answers you gave on {{date}} and from the information in your investor file. 1vest does not give you advice and does not recommend this fund.',
  'statement.result': 'Result',
  'statement.result.suitable': 'This fund is suitable for your situation',
  'statement.result.suitable.detail': 'Result valid until {{date}}.',
  'statement.result.not_suitable': 'This fund is not considered suitable for your situation',
  'statement.result.not_suitable.detail.1':
    'One of your answers does not match this fund. It is marked below.',
  'statement.result.not_suitable.detail.2':
    'Two of your answers do not match this fund. They are marked below.',
  'statement.result.not_suitable.detail.3':
    'Three of your answers do not match this fund. They are marked below.',
  'statement.result.not_suitable.detail.4':
    'Four of your answers do not match this fund. They are marked below.',
  'statement.alert.long_life':
    'The life of this fund exceeds ten years. It might not be fit for an investor who is unable to sustain such a long-term and illiquid commitment.',
  'statement.alert.unit_matching':
    'The fund rules allow transfer and purchase requests for units to be matched. This possibility does not guarantee or entitle you to exit or redeem your units.',
  'statement.reasons': 'Reasons',
  'statement.reasons.knowledge': 'Knowledge',
  'statement.reasons.experience': 'Experience',
  'statement.reasons.financial': 'Financial situation and ability to bear losses',
  'statement.reasons.objectives': 'Objectives and term',
  'statement.reasons.sustainability': 'Sustainability preferences',
  'statement.sustainability.none':
    'You did not express any sustainability preference: this criterion does not limit the choice of fund.',
  'statement.sustainability.wish.taxonomy':
    'You want at least {{share}} environmentally sustainable activities (EU taxonomy).',
  'statement.sustainability.wish.sfdr':
    'You want at least {{share}} sustainable investments within the meaning of SFDR.',
  'statement.sustainability.wish.pai':
    'You want the fund to consider its principal adverse impacts ({{topics}}).',
  'statement.sustainability.met.taxonomy': 'This fund commits to hold at least {{share}}.',
  'statement.sustainability.met.sfdr': 'This fund commits to hold at least {{share}}{{source}}.',
  'statement.sustainability.met.pai': 'This fund considers them{{source}}.',
  'statement.sustainability.source': ' (pre-contractual information of {{date}})',
  'statement.sustainability.not_considered': 'This fund does not consider them.',
  'statement.sustainability.unpublished':
    'This fund does not yet publish a commitment on this point.',
  'statement.sustainability.adapted':
    'You adapted your preferences for this subscription on {{date}} at {{time}}.',
  'statement.sustainability.topic.climate': 'climate and environment',
  'statement.sustainability.topic.social': 'social and employee matters, human rights',
  'statement.sustainability.topic.anti_corruption': 'anti-corruption and anti-bribery',
  'statement.badge.matches': 'Matches',
  'statement.badge.does_not_match': 'Does not match',
  'statement.knowledge.closed_ended':
    'Your answers show that you know how a closed-ended fund works: the capital is not guaranteed, you cannot exit before the end, and fees reduce the return.',
  'statement.knowledge.evergreen':
    'Your answers show that you know how an open-ended fund works: the capital is not guaranteed, a redemption may be deferred or reduced, and fees reduce the return.',
  'statement.knowledge.gaps.closed_ended':
    'Your answers show that some aspects of how a closed-ended fund works are still unfamiliar to you: {{topics}}.',
  'statement.knowledge.gaps.evergreen':
    'Your answers show that some aspects of how an open-ended fund works are still unfamiliar to you: {{topics}}.',
  'statement.topic.K1.closed_ended': 'exiting before the end of the fund',
  'statement.topic.K1.evergreen': 'how redemptions are carried out',
  'statement.topic.K2': 'whether the capital is guaranteed',
  'statement.topic.K3': 'how the value of the units is set',
  'statement.topic.K4': 'the effect of fees on the return',
  'statement.topic.K5.closed_ended': 'when the money invested comes back',
  'statement.topic.K5.evergreen': 'how long the units are locked',
  'statement.experience.held.unlisted_none':
    'You have held {{products}} over the last five years, and have made no unlisted investment.',
  'statement.experience.held.unlisted_some':
    'You have held {{products}} over the last five years, and made {{count}} unlisted investments.',
  'statement.experience.none.unlisted_none':
    'You have held no financial investment over the last five years and have made no unlisted investment.',
  'statement.experience.none.unlisted_some':
    'You have held no other financial investment over the last five years, but have made {{count}} unlisted investments.',
  'statement.experience.count.1_2': '1 or 2',
  'statement.experience.count.3_5': '3 to 5',
  'statement.experience.count.more_than_5': 'more than 5',
  'statement.experience.finance':
    'You have worked in finance for at least a year, or have had training in finance.',
  'statement.product.shares': 'shares',
  'statement.product.bonds': 'bonds',
  'statement.product.funds': 'funds',
  'statement.product.unit_linked_life_insurance': 'unit-linked life insurance',
  'statement.product.unlisted': 'unlisted securities',
  'statement.product.real_estate_funds': 'real estate funds',
  'statement.product.structured_products': 'structured products',
  'statement.financial.income': 'Annual household income: {{band}}.',
  'statement.financial.wealth': 'Net wealth: {{band}}.',
  'statement.financial.wealth_and_assets':
    'Net wealth: {{band}}, of which {{assets}} in financial investments.',
  'statement.financial.assets': 'Financial investments: {{band}}.',
  'statement.band.range': '{{from}} to {{to}}',
  'statement.band.range.part': '{{from}} to {{to}}',
  'statement.band.under': 'under {{to}}',
  'statement.band.over': 'over {{from}}',
  'statement.loss.none':
    'You stated that you could not bear any loss on this investment, whereas the capital invested in this fund is not guaranteed.',
  'statement.loss.limited': 'You stated that you could bear a limited loss on this investment.',
  'statement.loss.significant':
    'You stated that you could bear a significant loss on this investment.',
  'statement.loss.total': 'You stated that you could bear the loss of all of this investment.',
  'statement.aim.preserve': 'Your first aim is to preserve your savings.',
  'statement.aim.long_term_growth': 'Your first aim is to grow your savings over the long term.',
  'statement.aim.diversify': 'Your first aim is to diversify your investments.',
  'statement.aim.regular_income': 'Your first aim is to earn a regular income.',
  'statement.aim.no_distribution': 'This fund has paid no distribution to date.',
  'statement.term.closed_ended': ', about {{years}} years',
  'statement.term.evergreen': ' for at least {{years}} years',
  'statement.stay.closed_ended.yes':
    'You stated that you can leave this money invested until the end of the fund{{term}}, with no possibility of exit.',
  'statement.stay.closed_ended.no':
    'You stated that you cannot leave this money invested until the end of the fund{{term}}, whereas no exit is possible before then.',
  'statement.stay.closed_ended.not_sure':
    'You could not say whether you can leave this money invested until the end of the fund{{term}}, with no possibility of exit.',
  'statement.stay.evergreen.yes':
    'You stated that you can leave this money invested{{term}}, then wait if a redemption is deferred or reduced.',
  'statement.stay.evergreen.no':
    'You stated that you cannot leave this money invested{{term}}, nor wait if a redemption is deferred or reduced.',
  'statement.stay.evergreen.not_sure':
    'You could not say whether you can leave this money invested{{term}}, then wait if a redemption is deferred or reduced.',
  'statement.consent': 'Your consent',
  'statement.consent.text':
    'Regulation allows you to proceed if you confirm that you understand the risks. You gave this consent:',
  'statement.consent.quote':
    '“I understand that this fund is not considered suitable for my situation. I understand the risks and I wish to proceed.”',
  'statement.consent.record.m':
    'Consent given by {{name}} on {{date}} at {{time}}, in his investor space.',
  'statement.consent.record.f':
    'Consent given by {{name}} on {{date}} at {{time}}, in her investor space.',
  'statement.consent.record.x':
    'Consent given by {{name}} on {{date}} at {{time}}, in their investor space.',
  'statement.note': 'Please note',
  'statement.note.until':
    'If your situation changes before {{date}}, tell us in your space, under “My investor file”: the assessment will be carried out again. This statement is given to you before your subscription. You can find it in your space, under “My documents”.',
  'statement.note.changes':
    'If your situation changes, tell us in your space, under “My investor file”: the assessment will be carried out again. This statement is given to you before your subscription. You can find it in your space, under “My documents”.',
}
