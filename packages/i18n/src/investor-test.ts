// INV-46 and INV-47, the test of a direct order (D1 v199 `Test`, `TestResultat`,
// `TestAvertissement`; v203 `TestReponses`, `TestSecondEssai`, `TestBloque`, `TestEltifRefuse`).
// The questions and answers are D1's (TestReponses) where drawn, PRD 10's (lines 359 to 365)
// otherwise. Each answer key ends with core's code: the knowledge answers a, b, c in the order of
// the test's key, « Je ne sais pas » last.

export const investorTestFr = {
  'inv.test.title': 'Test du caractère approprié',
  'inv.test.part.knowledge': 'Connaissances',
  'inv.test.part.experience': 'Expérience',
  'inv.test.part.objectives': 'Objectifs',
  'inv.test.dont_know': 'Je ne sais pas',
  'inv.test.K1.closed_ended': 'Peut-on sortir d’un fonds fermé avant la fin de sa durée de vie ?',
  'inv.test.K1.closed_ended.a': 'Oui, à tout moment, comme pour un fonds coté en bourse',
  'inv.test.K1.closed_ended.b':
    'Non, en principe : l’argent reste investi jusqu’à la fin du fonds, sauf cas prévus par son règlement',
  'inv.test.K1.closed_ended.c': 'Oui, chaque année, à la date anniversaire de la souscription',
  'inv.test.K1.evergreen':
    'Dans un fonds ouvert, un rachat demandé est-il toujours exécuté à la date prévue ?',
  'inv.test.K1.evergreen.a': 'Oui, le rachat est garanti à la date prévue',
  'inv.test.K1.evergreen.b': 'Oui, dès que la durée de conservation recommandée est passée',
  'inv.test.K1.evergreen.c':
    'Non, il peut être reporté ou réduit si trop de rachats sont demandés en même temps',
  'inv.test.K2': 'Le capital investi est-il garanti ?',
  'inv.test.K2.a': 'Oui, le capital est garanti à l’échéance du fonds',
  'inv.test.K2.b': 'Oui, à condition de conserver mes parts pendant la durée recommandée',
  'inv.test.K2.c': 'Non, je peux perdre une partie ou la totalité du capital investi',
  'inv.test.K3': 'Comment la valeur des parts est-elle établie ?',
  'inv.test.K3.a':
    'Elle est calculée à dates fixes, à partir d’une estimation des entreprises détenues',
  'inv.test.K3.b': 'Elle suit en continu le cours de la bourse',
  'inv.test.K3.c': 'Elle est fixée à la souscription et ne change plus',
  'inv.test.K4': 'Quel est l’effet des frais sur le rendement ?',
  'inv.test.K4.a': 'Aucun : ils sont payés par la société de gestion',
  'inv.test.K4.b': 'Ils réduisent le rendement pour l’investisseur',
  'inv.test.K4.c': 'Ils ne comptent que si le fonds perd de l’argent',
  'inv.test.K5.closed_ended':
    'Quand l’argent investi dans un fonds fermé revient-il à l’investisseur ?',
  'inv.test.K5.closed_ended.a': 'Chaque année, sous forme de revenus garantis',
  'inv.test.K5.closed_ended.b': 'À sa demande, une fois la période de souscription close',
  'inv.test.K5.closed_ended.c':
    'Au fil de la vente des entreprises détenues, surtout dans les dernières années du fonds',
  'inv.test.K5.evergreen':
    'Pendant combien de temps est-il recommandé de conserver les parts d’un fonds ouvert ?',
  'inv.test.K5.evergreen.a': 'Au moins {{n}} ans, la durée de placement recommandée par le fonds',
  'inv.test.K5.evergreen.a.unknown': 'Plusieurs années : c’est un placement de long terme',
  'inv.test.K5.evergreen.b': 'Un an : ensuite, un rachat est toujours possible',
  'inv.test.K5.evergreen.c': 'Aucune durée : les parts se revendent à tout moment sans effet',
  'inv.test.E1': 'Quels placements avez-vous détenus ces cinq dernières années ?',
  'inv.test.E1.help':
    'Plusieurs réponses possibles. « Aucun de ces placements » décoche les autres.',
  'inv.test.E1.shares': 'Actions',
  'inv.test.E1.bonds': 'Obligations',
  'inv.test.E1.funds': 'Fonds (OPCVM, ETF)',
  'inv.test.E1.unit_linked_life_insurance': 'Assurance-vie en unités de compte',
  'inv.test.E1.unlisted': 'Non coté (capital-investissement, dette privée)',
  'inv.test.E1.real_estate_funds': 'Immobilier collectif (SCPI, OPCI)',
  'inv.test.E1.structured_products': 'Produits structurés',
  'inv.test.E1.none': 'Aucun de ces placements',
  'inv.test.E2': 'Combien d’investissements non cotés avez-vous réalisés ?',
  'inv.test.E2.help':
    'Fonds de capital-investissement ou de dette privée (FCPR, FCPI, FIP…), ou entreprises non cotées en direct.',
  'inv.test.E2.0': 'Aucun',
  'inv.test.E2.1_2': '1 ou 2',
  'inv.test.E2.3_5': '3 à 5',
  'inv.test.E2.more_than_5': 'Plus de 5',
  'inv.test.E3': 'Pour quel montant habituel ?',
  'inv.test.E3.help':
    'Par investissement non coté, en moyenne. Posée seulement si vous en avez réalisé au moins un.',
  'inv.test.E3.under_5k': 'Moins de 5 000 €',
  'inv.test.E3.5k_20k': 'De 5 000 à 20 000 €',
  'inv.test.E3.20k_50k': 'De 20 000 à 50 000 €',
  'inv.test.E3.over_50k': 'Plus de 50 000 €',
  'inv.test.E4':
    'Avez-vous travaillé au moins un an dans la finance, ou suivi une formation en finance ?',
  'inv.test.E4.help':
    'Par exemple dans une banque, une société de gestion ou un cabinet de conseil financier, ou un diplôme en finance.',
  'inv.test.yes': 'Oui',
  'inv.test.no': 'Non',
  'inv.test.O1.closed_ended':
    'Pouvez-vous laisser cet argent investi jusqu’à la fin du fonds, soit environ {{n}} ans, sans possibilité de sortie ?',
  'inv.test.O1.closed_ended.unknown':
    'Pouvez-vous laisser cet argent investi jusqu’à la fin du fonds, sans possibilité de sortie ?',
  'inv.test.O1.evergreen':
    'Pouvez-vous laisser cet argent investi au moins {{n}} ans, puis attendre si un rachat est reporté ou réduit ?',
  'inv.test.O1.evergreen.unknown':
    'Pouvez-vous laisser cet argent investi pendant de longues années, puis attendre si un rachat est reporté ou réduit ?',
  'inv.test.O1.unknown.help':
    'La durée de placement recommandée de ce fonds n’est pas encore publiée.',
  'inv.test.O1.not_sure.m': 'Je ne suis pas sûr',
  'inv.test.O1.not_sure.f': 'Je ne suis pas sûre',
  'inv.test.O2': 'Quelle perte pourriez-vous supporter sur ce placement ?',
  'inv.test.O2.none': 'Aucune : je ne veux pas perdre d’argent',
  'inv.test.O2.limited': 'Limitée : une petite partie de la somme',
  'inv.test.O2.significant': 'Importante : une grande partie de la somme',
  'inv.test.O2.total': 'Totale : je peux perdre toute la somme investie',
  'inv.test.O3': 'Que cherchez-vous d’abord ?',
  'inv.test.O3.help': 'Une seule réponse : celle qui compte le plus pour vous.',
  'inv.test.O3.preserve': 'Préserver mon épargne',
  'inv.test.O3.long_term_growth': 'Faire croître mon épargne à long terme',
  'inv.test.O3.diversify': 'Diversifier mon patrimoine',
  'inv.test.O3.regular_income': 'Obtenir des revenus réguliers',
  'inv.test.objectives.title': 'Avant les questions sur vos objectifs',
  'inv.test.objectives.body':
    'Rappel de votre situation financière, saisie à l’étape « Situation professionnelle et financière » : revenus annuels du foyer, patrimoine net et placements financiers.',
  'inv.test.objectives.edit': 'Modifier',
  // The side column (D1 v203 `Test`).
  'inv.test.why.title': 'À quoi sert ce questionnaire',
  'inv.test.why.law':
    'La loi demande à 1vest de vérifier que ce type de placement correspond à vos connaissances et à votre expérience. Il n’y a pas de piège.',
  'inv.test.why.advice':
    '1vest ne donne pas de conseil et ne recommande pas de fonds. Le résultat peut être un avertissement ou un refus.',
  'inv.test.parts.title': 'Les trois parties',
  'inv.test.parts.answers.one': '{{n}} réponse sur {{total}}',
  'inv.test.parts.answers.other': '{{n}} réponses sur {{total}}',
  'inv.test.parts.questions.one': '{{n}} question',
  'inv.test.parts.questions.other': '{{n}} questions',
  'inv.test.situation.title': 'Votre situation financière',
  'inv.test.situation.lead':
    'Reprise de l’étape « Situation professionnelle et financière ». Elle ne vous est pas redemandée.',
  'inv.test.situation.edit': 'Modifier ma situation',
  'inv.test.see': 'Voir le résultat',
  'inv.test.failed': 'Vos réponses n’ont pas été enregistrées. Réessayez dans un instant.',
  // The results (D1 v199 `TestResultat`, `TestAvertissement`; v203 the refusals).
  'inv.test.result.title': 'Résultat du test',
  'inv.test.result.appropriate': 'Résultat : approprié',
  'inv.test.result.appropriate.body':
    'Ce type de placement correspond à vos connaissances et à votre expérience.',
  'inv.test.result.kind': 'Type de fonds',
  'inv.test.result.kind.closed_ended': 'Fonds fermé',
  'inv.test.result.kind.evergreen': 'Fonds ouvert (evergreen)',
  'inv.test.result.kind.eltif': 'Fonds européen d’investissement à long terme (ELTIF)',
  'inv.test.result.fund': 'Fonds',
  'inv.test.result.date': 'Date du résultat',
  'inv.test.result.until': 'Valable jusqu’au',
  'inv.test.result.until.value': '{{date}} pour les fonds du même type',
  // An ELTIF found suitable (D1 v214 `TestEltifAdapte`).
  'inv.test.suitable': 'Résultat\u00a0: adapté',
  'inv.test.suitable.body':
    'D’après vos réponses, ce fonds est considéré comme adapté à votre situation.',
  'inv.test.suitable.keep': 'À retenir',
  'inv.test.suitable.means.go':
    'Vous pouvez continuer votre souscription. Ce résultat repose sur vos réponses\u00a0: ce n’est pas un conseil, et 1vest ne vous recommande pas ce fonds.',
  'inv.test.result.means': 'Ce que ce résultat veut dire',
  'inv.test.result.means.go':
    'Vous pouvez continuer votre souscription. Ce résultat n’est pas un conseil : 1vest ne vous recommande pas ce fonds et ne juge pas s’il convient à votre situation.',
  'inv.test.result.means.change':
    'Si votre situation change, vous pourrez le signaler depuis votre profil avec « Ma situation a changé ».',
  'inv.test.warning': 'Résultat : avertissement',
  'inv.test.warning.body':
    'Ce placement peut ne pas être adapté à vos connaissances ou à votre expérience. Vous pouvez continuer après avoir lu les points ci-dessous.',
  'inv.test.warning.points': 'Les points concernés',
  'inv.test.reason.no_experience': 'Vous n’avez pas encore investi dans des sociétés non cotées',
  'inv.test.reason.no_experience.body': 'Ce serait votre premier placement de ce type.',
  'inv.test.declare.title': 'Votre déclaration',
  'inv.test.declare':
    'J’ai compris que ce placement peut ne pas être adapté à mes connaissances ou à mon expérience, et je souhaite continuer.',
  'inv.test.declare.help':
    'Cette déclaration est enregistrée avec sa date et son heure. Elle ne peut être faite que par vous.',
  'inv.test.fund.reread': 'Relire la fiche du fonds',
  'inv.test.adviser.m': 'Être accompagné par un conseiller',
  'inv.test.adviser.f': 'Être accompagnée par un conseiller',
  'inv.test.retry.title': 'Avant votre second essai',
  'inv.test.retry.banner': 'Quelques réponses ne correspondent pas à ce type de fonds',
  'inv.test.retry.banner.body':
    'Relisez les explications ci-dessous, puis répondez une seconde fois aux questions sur vos connaissances. Ce second essai est le dernier.',
  'inv.test.retry.review': 'Les questions à revoir',
  'inv.test.retry.keep': 'À retenir : {{text}}',
  'inv.test.retry.second': 'Votre second essai',
  'inv.test.retry.second.body':
    'Seules les cinq questions sur vos connaissances vous sont posées à nouveau : vos réponses sur votre expérience et vos objectifs sont gardées. Vos deux essais sont enregistrés.',
  'inv.test.retry.go': 'Répondre une seconde fois',
  'inv.test.topic.K1.closed_ended': 'La sortie avant la fin du fonds',
  'inv.test.topic.K1.evergreen': 'Le blocage des parts',
  'inv.test.topic.K2': 'La garantie du capital',
  'inv.test.topic.K3': 'La valeur des parts',
  'inv.test.topic.K4': 'L’effet des frais',
  'inv.test.topic.K5.closed_ended': 'Le retour de l’argent investi',
  'inv.test.topic.K5.evergreen': 'La durée de placement',
  'inv.test.point.K1.closed_ended':
    'Dans un fonds fermé, l’argent reste investi jusqu’à la fin du fonds, sauf dans les cas prévus par son règlement.',
  'inv.test.point.K1.evergreen':
    'Dans un fonds ouvert, un rachat demandé peut être reporté ou réduit : il n’est jamais garanti à la date prévue.',
  'inv.test.point.K2':
    'Le capital investi n’est pas garanti : vous pouvez perdre une partie ou la totalité de la somme investie.',
  'inv.test.point.K3':
    'Elle est calculée à dates fixes, à partir d’une estimation des entreprises détenues, qui ne sont pas cotées.',
  'inv.test.point.K4': 'Les frais réduisent le rendement que vous recevez.',
  'inv.test.point.K5.closed_ended':
    'Il revient au fil de la vente des entreprises détenues, surtout dans les dernières années du fonds.',
  'inv.test.point.K5.evergreen':
    'Ce fonds recommande de garder vos parts au moins {{n}} ans. Une sortie plus tôt est possible, mais pas garantie.',
  'inv.test.point.K5.evergreen.unknown':
    'Un fonds ouvert se garde de longues années. Une sortie plus tôt est possible, mais pas garantie.',
  'inv.test.topics.K1.closed_ended': 'la sortie de votre argent',
  'inv.test.topics.K1.evergreen': 'la limite des rachats',
  'inv.test.topics.K2': 'la garantie du capital',
  'inv.test.topics.K3': 'la valeur des parts',
  'inv.test.topics.K4': 'l’effet des frais',
  'inv.test.topics.K5.closed_ended': 'le retour de l’argent investi',
  'inv.test.topics.K5.evergreen': 'la durée de placement',
  'inv.test.keep.K1.closed_ended':
    'dans un fonds fermé, l’argent reste investi jusqu’à la fin du fonds. Une sortie plus tôt n’est possible que dans les cas prévus par son règlement.',
  'inv.test.keep.K1.evergreen':
    'si trop de rachats sont demandés en même temps, le fonds peut les reporter ou les réduire. Un rachat n’est jamais garanti à une date.',
  'inv.test.keep.K2':
    'le capital investi n’est pas garanti. Vous pouvez perdre une partie ou la totalité de la somme investie.',
  'inv.test.keep.K3':
    'les entreprises détenues ne sont pas cotées. La valeur des parts est calculée à dates fixes, à partir d’une estimation de ces entreprises.',
  'inv.test.keep.K4':
    'les frais sont payés par le fonds ou sur votre versement. Ils réduisent le rendement que vous recevez.',
  'inv.test.keep.K5.closed_ended':
    'l’argent revient au fil de la vente des entreprises détenues, surtout dans les dernières années du fonds. Ni la date ni le montant ne sont garantis.',
  'inv.test.keep.K5.evergreen':
    'ce fonds recommande de garder vos parts au moins {{n}} ans. Une sortie plus tôt est possible, mais pas garantie.',
  'inv.test.keep.K5.evergreen.unknown':
    'un fonds ouvert se garde de longues années. Une sortie plus tôt est possible, mais pas garantie.',
  'inv.test.reason.e1_none_e2_some': 'Deux de vos réponses ne concordent pas',
  'inv.test.reason.e1_none_e2_some.body':
    'Vous avez indiqué n’avoir détenu aucun de ces placements, mais avoir réalisé des investissements non cotés. Vous pouvez revoir vos réponses sur votre expérience.',
  'inv.test.reason.cannot_stay_invested': 'La durée de votre placement',
  'inv.test.reason.cannot_stay_invested.closed_ended.m':
    'Vous n’êtes pas certain de pouvoir laisser cet argent investi jusqu’à la fin du fonds, soit environ {{n}} ans. Une sortie plus tôt n’est en principe pas possible.',
  'inv.test.reason.cannot_stay_invested.closed_ended.f':
    'Vous n’êtes pas certaine de pouvoir laisser cet argent investi jusqu’à la fin du fonds, soit environ {{n}} ans. Une sortie plus tôt n’est en principe pas possible.',
  'inv.test.reason.cannot_stay_invested.closed_ended.unknown.m':
    'Vous n’êtes pas certain de pouvoir laisser cet argent investi jusqu’à la fin du fonds. Une sortie plus tôt n’est en principe pas possible.',
  'inv.test.reason.cannot_stay_invested.closed_ended.unknown.f':
    'Vous n’êtes pas certaine de pouvoir laisser cet argent investi jusqu’à la fin du fonds. Une sortie plus tôt n’est en principe pas possible.',
  'inv.test.reason.cannot_stay_invested.evergreen.m':
    'Vous n’êtes pas certain de pouvoir laisser cet argent investi au moins {{n}} ans, et un rachat peut être reporté ou réduit.',
  'inv.test.reason.cannot_stay_invested.evergreen.f':
    'Vous n’êtes pas certaine de pouvoir laisser cet argent investi au moins {{n}} ans, et un rachat peut être reporté ou réduit.',
  'inv.test.reason.cannot_stay_invested.evergreen.unknown.m':
    'Vous n’êtes pas certain de pouvoir laisser cet argent investi de longues années, et un rachat peut être reporté ou réduit.',
  'inv.test.reason.cannot_stay_invested.evergreen.unknown.f':
    'Vous n’êtes pas certaine de pouvoir laisser cet argent investi de longues années, et un rachat peut être reporté ou réduit.',
  'inv.test.reason.fund_does_not_distribute': 'Les revenus réguliers',
  'inv.test.reason.fund_does_not_distribute.body':
    'Vous cherchez d’abord des revenus réguliers. Ce fonds ne prévoit pas d’en verser : ce que vous en retirez vient de la vente de vos parts.',
  'inv.test.motive.experience': 'Votre expérience',
  'inv.test.motive.experience.body':
    'Vous n’avez pas encore investi dans des sociétés non cotées : ce serait votre premier placement de ce type.',
  'inv.test.motive.duration': 'La durée de votre placement',
  'inv.test.motive.duration.body':
    'Vous avez indiqué ne pas pouvoir laisser cet argent investi aussi longtemps que ce fonds le demande. Un rachat peut être reporté ou réduit.',
  'inv.test.motive.life': 'La durée de ce fonds',
  'inv.test.motive.life.evergreen':
    'Ce fonds n’a pas de date de fin : votre argent peut y rester investi plus de dix ans.',
  'inv.test.motive.life.closed_ended': 'La durée de vie de ce fonds dépasse dix ans.',
  'inv.test.consent.body':
    'Ce fonds n’est pas considéré comme adapté à votre situation. Vous pouvez tout de même continuer, après avoir lu les motifs et donné votre accord.',
  'inv.test.consent.title': 'Votre accord',
  'inv.test.consent':
    'J’ai compris que ce fonds n’est pas considéré comme adapté à ma situation. Je comprends les risques et je souhaite poursuivre.',
  'inv.test.consent.help':
    'Cet accord est enregistré avec sa date et son heure. Il ne peut être donné que par vous, et il figure dans votre déclaration d’adéquation.',
  'inv.test.topics.and': ' et ',
  'inv.test.blocked': 'Résultat : non approprié',
  'inv.test.blocked.body':
    'Ce type de placement ne correspond pas, aujourd’hui, à vos connaissances. La souscription en ligne de ce fonds ne vous est donc pas proposée.',
  'inv.test.blocked.why': 'Pourquoi',
  'inv.test.blocked.why.body':
    'Après vos deux essais, plusieurs réponses sur le fonctionnement de ce fonds ne correspondaient pas : {{topics}}. Ce résultat ne juge pas votre situation : il dit seulement que ce placement demande des connaissances que le test n’a pas retrouvées.',
  'inv.test.funds': 'Les fiches des fonds restent consultables',
  'inv.test.home': 'Revenir à l’accueil',
  'inv.test.refused': 'Résultat : non adapté',
  'inv.test.refused.body':
    'Ce fonds n’est pas considéré comme adapté à votre situation. Dans ce cas, 1vest ne propose pas sa souscription en ligne.',
  'inv.test.refused.reasons': 'Les motifs',
  'inv.test.motive.knowledge': 'Vos connaissances',
  'inv.test.motive.knowledge.body':
    'Plusieurs réponses montrent que le fonctionnement de ce fonds n’est pas encore connu : {{topics}}.',
  'inv.test.motive.loss': 'Votre capacité à supporter des pertes',
  'inv.test.motive.loss.body':
    'Vous avez indiqué ne pouvoir supporter aucune perte sur ce placement. Le capital investi dans ce fonds n’est pas garanti.',
  'inv.test.statement.title': 'Votre déclaration d’adéquation',
  'inv.test.statement': 'Déclaration d’adéquation',
  'inv.test.statement.meta': 'Établie le {{date}} · PDF',
  'inv.test.statement.body':
    'Elle reprend ces motifs. Elle vous est remise dans tous les cas, et vous la retrouvez dans « Mes documents ».',
  // An ELTIF found suitable lists no motive (D1 v214 `TestEltifAdapte`).
  'inv.test.statement.body.suitable':
    'Elle reprend votre évaluation. Elle vous est remise dans tous les cas, et vous la retrouvez dans « Mes documents ».',
} as const

export const investorTestEn: Record<keyof typeof investorTestFr, string> = {
  'inv.test.title': 'Appropriateness test',
  'inv.test.part.knowledge': 'Knowledge',
  'inv.test.part.experience': 'Experience',
  'inv.test.part.objectives': 'Objectives',
  'inv.test.dont_know': 'I don’t know',
  'inv.test.K1.closed_ended': 'Can you leave a closed-ended fund before the end of its life?',
  'inv.test.K1.closed_ended.a': 'Yes, at any time, as with a listed fund',
  'inv.test.K1.closed_ended.b':
    'No, as a rule: the money stays invested until the fund ends, save for cases its rules provide',
  'inv.test.K1.closed_ended.c': 'Yes, each year, on the anniversary of the subscription',
  'inv.test.K1.evergreen':
    'In an open-ended fund, is a redemption request always met on the set date?',
  'inv.test.K1.evergreen.a': 'Yes, the redemption is guaranteed on the set date',
  'inv.test.K1.evergreen.b': 'Yes, once the recommended holding period has passed',
  'inv.test.K1.evergreen.c':
    'No, it can be deferred or reduced if too many redemptions are requested at once',
  'inv.test.K2': 'Is the capital invested guaranteed?',
  'inv.test.K2.a': 'Yes, the capital is guaranteed when the fund ends',
  'inv.test.K2.b': 'Yes, provided I keep my units for the recommended period',
  'inv.test.K2.c': 'No, I can lose part or all of the capital invested',
  'inv.test.K3': 'How is the value of the units set?',
  'inv.test.K3.a': 'It is calculated on set dates, from a valuation of the companies held',
  'inv.test.K3.b': 'It follows the stock market continuously',
  'inv.test.K3.c': 'It is set at subscription and never changes',
  'inv.test.K4': 'What do fees do to the return?',
  'inv.test.K4.a': 'Nothing: the management company pays them',
  'inv.test.K4.b': 'They reduce the investor’s return',
  'inv.test.K4.c': 'They only count if the fund loses money',
  'inv.test.K5.closed_ended':
    'When does the money invested in a closed-ended fund come back to the investor?',
  'inv.test.K5.closed_ended.a': 'Each year, as guaranteed income',
  'inv.test.K5.closed_ended.b': 'On request, once the subscription period has closed',
  'inv.test.K5.closed_ended.c': 'As the companies held are sold, mostly in the fund’s last years',
  'inv.test.K5.evergreen': 'How long is it recommended to keep the units of an open-ended fund?',
  'inv.test.K5.evergreen.a': 'At least {{n}} years, the holding period the fund recommends',
  'inv.test.K5.evergreen.a.unknown': 'Several years: it is a long-term investment',
  'inv.test.K5.evergreen.b': 'One year: after that, a redemption is always possible',
  'inv.test.K5.evergreen.c': 'No period: units can be sold at any time with no effect',
  'inv.test.E1': 'Which investments have you held in the last five years?',
  'inv.test.E1.help': 'Several answers possible. “None of these investments” unticks the others.',
  'inv.test.E1.shares': 'Shares',
  'inv.test.E1.bonds': 'Bonds',
  'inv.test.E1.funds': 'Funds (UCITS, ETFs)',
  'inv.test.E1.unit_linked_life_insurance': 'Unit-linked life insurance',
  'inv.test.E1.unlisted': 'Unlisted (private equity, private debt)',
  'inv.test.E1.real_estate_funds': 'Real estate funds (SCPI, OPCI)',
  'inv.test.E1.structured_products': 'Structured products',
  'inv.test.E1.none': 'None of these investments',
  'inv.test.E2': 'How many unlisted investments have you made?',
  'inv.test.E2.help':
    'Private equity or private debt funds (FCPR, FCPI, FIP…), or unlisted companies held directly.',
  'inv.test.E2.0': 'None',
  'inv.test.E2.1_2': '1 or 2',
  'inv.test.E2.3_5': '3 to 5',
  'inv.test.E2.more_than_5': 'More than 5',
  'inv.test.E3': 'For what usual amount?',
  'inv.test.E3.help':
    'Per unlisted investment, on average. Asked only if you have made at least one.',
  'inv.test.E3.under_5k': 'Under €5,000',
  'inv.test.E3.5k_20k': '€5,000 to €20,000',
  'inv.test.E3.20k_50k': '€20,000 to €50,000',
  'inv.test.E3.over_50k': 'Over €50,000',
  'inv.test.E4': 'Have you worked in finance for at least a year, or trained in finance?',
  'inv.test.E4.help':
    'For example in a bank, an asset manager or a financial advisory firm, or a degree in finance.',
  'inv.test.yes': 'Yes',
  'inv.test.no': 'No',
  'inv.test.O1.closed_ended':
    'Can you leave this money invested until the fund ends, about {{n}} years, with no way out?',
  'inv.test.O1.closed_ended.unknown':
    'Can you leave this money invested until the fund ends, with no way out?',
  'inv.test.O1.evergreen':
    'Can you leave this money invested for at least {{n}} years, then wait if a redemption is deferred or reduced?',
  'inv.test.O1.evergreen.unknown':
    'Can you leave this money invested for many years, then wait if a redemption is deferred or reduced?',
  'inv.test.O1.unknown.help': 'This fund’s recommended holding period is not published yet.',
  'inv.test.O1.not_sure.m': 'I am not sure',
  'inv.test.O1.not_sure.f': 'I am not sure',
  'inv.test.O2': 'What loss could you bear on this investment?',
  'inv.test.O2.none': 'None: I do not want to lose money',
  'inv.test.O2.limited': 'Limited: a small part of the sum',
  'inv.test.O2.significant': 'Significant: a large part of the sum',
  'inv.test.O2.total': 'Total: I can lose all the sum invested',
  'inv.test.O3': 'What are you looking for first?',
  'inv.test.O3.help': 'One answer only: the one that matters most to you.',
  'inv.test.O3.preserve': 'Preserve my savings',
  'inv.test.O3.long_term_growth': 'Grow my savings over the long term',
  'inv.test.O3.diversify': 'Diversify my wealth',
  'inv.test.O3.regular_income': 'Earn regular income',
  'inv.test.objectives.title': 'Before the questions on your objectives',
  'inv.test.objectives.body':
    'A reminder of your financial situation, given at the “Employment and financial situation” step: the household’s annual income, net wealth and financial investments.',
  'inv.test.objectives.edit': 'Change',
  'inv.test.why.title': 'What this questionnaire is for',
  'inv.test.why.law':
    'The law asks 1vest to check that this kind of investment matches your knowledge and experience. There is no trick.',
  'inv.test.why.advice':
    '1vest gives no advice and recommends no fund. The result may be a warning or a refusal.',
  'inv.test.parts.title': 'The three parts',
  'inv.test.parts.answers.one': '{{n}} answer out of {{total}}',
  'inv.test.parts.answers.other': '{{n}} answers out of {{total}}',
  'inv.test.parts.questions.one': '{{n}} question',
  'inv.test.parts.questions.other': '{{n}} questions',
  'inv.test.situation.title': 'Your financial situation',
  'inv.test.situation.lead':
    'Taken from the “Employment and financial situation” step. You are not asked again.',
  'inv.test.situation.edit': 'Change my situation',
  'inv.test.see': 'See the result',
  'inv.test.failed': 'Your answers were not saved. Try again in a moment.',
  'inv.test.result.title': 'Test result',
  'inv.test.result.appropriate': 'Result: appropriate',
  'inv.test.result.appropriate.body':
    'This kind of investment matches your knowledge and experience.',
  'inv.test.result.kind': 'Kind of fund',
  'inv.test.result.kind.closed_ended': 'Closed-ended fund',
  'inv.test.result.kind.evergreen': 'Open-ended fund (evergreen)',
  'inv.test.result.kind.eltif': 'European long-term investment fund (ELTIF)',
  'inv.test.result.fund': 'Fund',
  'inv.test.result.date': 'Date of the result',
  'inv.test.result.until': 'Valid until',
  'inv.test.result.until.value': '{{date}} for funds of the same kind',
  'inv.test.suitable': 'Result: suitable',
  'inv.test.suitable.body':
    'From your answers, this fund is considered suitable for your situation.',
  'inv.test.suitable.keep': 'To keep in mind',
  'inv.test.suitable.means.go':
    'You can go on with your subscription. This result rests on your answers: it is not advice, and 1vest does not recommend this fund.',
  'inv.test.result.means': 'What this result means',
  'inv.test.result.means.go':
    'You can go on with your subscription. This result is not advice: 1vest does not recommend this fund and does not judge whether it suits your situation.',
  'inv.test.result.means.change':
    'If your situation changes, you can say so from your profile with “My situation has changed”.',
  'inv.test.warning': 'Result: warning',
  'inv.test.warning.body':
    'This investment may not suit your knowledge or experience. You can go on after reading the points below.',
  'inv.test.warning.points': 'The points concerned',
  'inv.test.reason.no_experience': 'You have not yet invested in unlisted companies',
  'inv.test.reason.no_experience.body': 'This would be your first investment of this kind.',
  'inv.test.declare.title': 'Your statement',
  'inv.test.declare':
    'I understand that this investment may not suit my knowledge or experience, and I wish to go on.',
  'inv.test.declare.help':
    'This statement is recorded with its date and time. Only you can make it.',
  'inv.test.fund.reread': 'Read the fund page again',
  'inv.test.adviser.m': 'Get help from an adviser',
  'inv.test.adviser.f': 'Get help from an adviser',
  'inv.test.retry.title': 'Before your second attempt',
  'inv.test.retry.banner': 'Some answers do not match this kind of fund',
  'inv.test.retry.banner.body':
    'Read the explanations below, then answer the questions on your knowledge a second time. This second attempt is the last.',
  'inv.test.retry.review': 'The questions to review',
  'inv.test.retry.keep': 'To remember: {{text}}',
  'inv.test.retry.second': 'Your second attempt',
  'inv.test.retry.second.body':
    'Only the five questions on your knowledge are asked again: your answers on your experience and objectives are kept. Both attempts are recorded.',
  'inv.test.retry.go': 'Answer a second time',
  'inv.test.topic.K1.closed_ended': 'Leaving before the fund ends',
  'inv.test.topic.K1.evergreen': 'Units locked in',
  'inv.test.topic.K2': 'The capital guarantee',
  'inv.test.topic.K3': 'The value of the units',
  'inv.test.topic.K4': 'The effect of fees',
  'inv.test.topic.K5.closed_ended': 'Getting the money invested back',
  'inv.test.topic.K5.evergreen': 'The holding period',
  'inv.test.point.K1.closed_ended':
    'In a closed-ended fund, the money stays invested until the fund ends, save for cases its rules provide.',
  'inv.test.point.K1.evergreen':
    'In an open-ended fund, a redemption request can be deferred or reduced: it is never guaranteed on the set date.',
  'inv.test.point.K2':
    'The capital invested is not guaranteed: you can lose part or all of the sum invested.',
  'inv.test.point.K3':
    'It is calculated on set dates, from a valuation of the companies held, which are not listed.',
  'inv.test.point.K4': 'Fees reduce the return you receive.',
  'inv.test.point.K5.closed_ended':
    'It comes back as the companies held are sold, mostly in the fund’s last years.',
  'inv.test.point.K5.evergreen':
    'This fund recommends keeping your units at least {{n}} years. Leaving earlier is possible, but not guaranteed.',
  'inv.test.point.K5.evergreen.unknown':
    'An open-ended fund is held for many years. Leaving earlier is possible, but not guaranteed.',
  'inv.test.topics.K1.closed_ended': 'getting your money out',
  'inv.test.topics.K1.evergreen': 'the limit on redemptions',
  'inv.test.topics.K2': 'the capital guarantee',
  'inv.test.topics.K3': 'the value of the units',
  'inv.test.topics.K4': 'the effect of fees',
  'inv.test.topics.K5.closed_ended': 'getting the money invested back',
  'inv.test.topics.K5.evergreen': 'the holding period',
  'inv.test.keep.K1.closed_ended':
    'in a closed-ended fund, the money stays invested until the fund ends. Leaving earlier is only possible in the cases its rules provide.',
  'inv.test.keep.K1.evergreen':
    'if too many redemptions are requested at once, the fund can defer or reduce them. A redemption is never guaranteed on a date.',
  'inv.test.keep.K2':
    'the capital invested is not guaranteed. You can lose part or all of the sum invested.',
  'inv.test.keep.K3':
    'the companies held are not listed. The value of the units is calculated on set dates, from a valuation of these companies.',
  'inv.test.keep.K4':
    'fees are paid by the fund or out of your payment. They reduce the return you receive.',
  'inv.test.keep.K5.closed_ended':
    'the money comes back as the companies held are sold, mostly in the fund’s last years. Neither the date nor the amount is guaranteed.',
  'inv.test.keep.K5.evergreen':
    'this fund recommends keeping your units at least {{n}} years. Leaving earlier is possible, but not guaranteed.',
  'inv.test.keep.K5.evergreen.unknown':
    'an open-ended fund is held for many years. Leaving earlier is possible, but not guaranteed.',
  'inv.test.reason.e1_none_e2_some': 'Two of your answers do not match',
  'inv.test.reason.e1_none_e2_some.body':
    'You said you held none of these investments, but that you made unlisted investments. You can review your answers on your experience.',
  'inv.test.reason.cannot_stay_invested': 'How long you can stay invested',
  'inv.test.reason.cannot_stay_invested.closed_ended.m':
    'You are not sure you can leave this money invested until the fund ends, about {{n}} years. Leaving earlier is, as a rule, not possible.',
  'inv.test.reason.cannot_stay_invested.closed_ended.f':
    'You are not sure you can leave this money invested until the fund ends, about {{n}} years. Leaving earlier is, as a rule, not possible.',
  'inv.test.reason.cannot_stay_invested.closed_ended.unknown.m':
    'You are not sure you can leave this money invested until the fund ends. Leaving earlier is, as a rule, not possible.',
  'inv.test.reason.cannot_stay_invested.closed_ended.unknown.f':
    'You are not sure you can leave this money invested until the fund ends. Leaving earlier is, as a rule, not possible.',
  'inv.test.reason.cannot_stay_invested.evergreen.m':
    'You are not sure you can leave this money invested for at least {{n}} years, and a redemption can be deferred or reduced.',
  'inv.test.reason.cannot_stay_invested.evergreen.f':
    'You are not sure you can leave this money invested for at least {{n}} years, and a redemption can be deferred or reduced.',
  'inv.test.reason.cannot_stay_invested.evergreen.unknown.m':
    'You are not sure you can leave this money invested for many years, and a redemption can be deferred or reduced.',
  'inv.test.reason.cannot_stay_invested.evergreen.unknown.f':
    'You are not sure you can leave this money invested for many years, and a redemption can be deferred or reduced.',
  'inv.test.reason.fund_does_not_distribute': 'Regular income',
  'inv.test.reason.fund_does_not_distribute.body':
    'You are looking first for regular income. This fund does not plan to pay any: what you take out of it comes from selling your units.',
  'inv.test.motive.experience': 'Your experience',
  'inv.test.motive.experience.body':
    'You have not yet invested in unlisted companies: this would be your first investment of this kind.',
  'inv.test.motive.duration': 'How long you can stay invested',
  'inv.test.motive.duration.body':
    'You said you cannot leave this money invested as long as this fund requires. A redemption can be deferred or reduced.',
  'inv.test.motive.life': 'This fund’s duration',
  'inv.test.motive.life.evergreen':
    'This fund has no end date: your money may stay invested in it for more than ten years.',
  'inv.test.motive.life.closed_ended': 'This fund’s life is longer than ten years.',
  'inv.test.consent.body':
    'This fund is not considered suitable for your situation. You can still go on, after reading the reasons and giving your consent.',
  'inv.test.consent.title': 'Your consent',
  'inv.test.consent':
    'I understand that this fund is not considered suitable for my situation. I understand the risks and I wish to go on.',
  'inv.test.consent.help':
    'This consent is recorded with its date and time. Only you can give it, and it appears in your suitability statement.',
  'inv.test.topics.and': ' and ',
  'inv.test.blocked': 'Result: not appropriate',
  'inv.test.blocked.body':
    'This kind of investment does not match your knowledge today. Subscribing to this fund online is therefore not offered to you.',
  'inv.test.blocked.why': 'Why',
  'inv.test.blocked.why.body':
    'After your two attempts, several answers on how this fund works did not match: {{topics}}. This result does not judge your situation: it only says that this investment needs knowledge the test did not find.',
  'inv.test.funds': 'The fund pages remain open to you',
  'inv.test.home': 'Back to the home page',
  'inv.test.refused': 'Result: not suitable',
  'inv.test.refused.body':
    'This fund is not considered suitable for your situation. In this case, 1vest does not offer to subscribe to it online.',
  'inv.test.refused.reasons': 'The reasons',
  'inv.test.motive.knowledge': 'Your knowledge',
  'inv.test.motive.knowledge.body':
    'Several answers show that how this fund works is not yet known: {{topics}}.',
  'inv.test.motive.loss': 'Your ability to bear losses',
  'inv.test.motive.loss.body':
    'You said you could bear no loss on this investment. The capital invested in this fund is not guaranteed.',
  'inv.test.statement.title': 'Your suitability statement',
  'inv.test.statement': 'Suitability statement',
  'inv.test.statement.meta': 'Issued on {{date}} · PDF',
  'inv.test.statement.body':
    'It sets out these reasons. It is given to you in every case, and you find it in “My documents”.',
  'inv.test.statement.body.suitable':
    'It sets out your assessment. It is given to you in every case, and you find it in “My documents”.',
}
