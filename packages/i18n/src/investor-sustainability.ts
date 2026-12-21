// #35, INV-46 and INV-47 for an ELTIF sold directly (D1 (suite) v35, `DurabiliteAdequation`):
// question 13 « Durabilité » (S1), its second screen 13 bis (S2), and the result when the fund
// does not meet the preferences. The sentences on what she wants and what the fund publishes are
// the statement's (`statement.sustainability.*`).

export const investorSustainabilityFr = {
  'inv.test.part.sustainability': 'Durabilité',
  'inv.test.parts.title.eltif': 'Les quatre parties',
  'inv.test.why.law.eltif':
    'La loi demande à 1vest de vérifier que ce fonds est adapté à votre situation : vos connaissances, votre expérience, votre situation financière, vos objectifs et vos préférences en matière de durabilité. Il n’y a pas de piège.',
  'inv.test.why.advice.eltif':
    '1vest ne donne pas de conseil et ne recommande pas de fonds. Le résultat vous est remis dans une déclaration d’adéquation.',
  'inv.test.S1':
    'Souhaitez-vous que ce placement respecte des préférences en matière de durabilité ?',
  'inv.test.S1.help':
    'Ce sont des critères environnementaux, sociaux et de gouvernance définis par les règlements européens : une part d’activités durables, une part d’investissements durables, ou la prise en compte des principales incidences négatives. Votre réponse ne vous empêche pas de souscrire.',
  'inv.test.S1.no': 'Non, je n’ai pas de préférence en matière de durabilité',
  'inv.test.S1.yes': 'Oui, je souhaite choisir un ou plusieurs critères',
  'inv.test.S1.yes.desc': 'Vous les choisissez à la question suivante.',
  'inv.test.S2': 'Quels critères ce placement doit-il respecter ?',
  'inv.test.S2.help': 'Vous pouvez en choisir plusieurs : le fonds devra respecter chacun d’eux.',
  'inv.test.S2.taxonomy':
    'Une part minimale d’activités durables sur le plan environnemental (taxonomie européenne)',
  'inv.test.S2.taxonomy.desc':
    'Des activités qui contribuent nettement à un objectif environnemental, selon le règlement (UE) 2020/852.',
  'inv.test.S2.sfdr': 'Une part minimale d’investissements durables (règlement SFDR)',
  'inv.test.S2.sfdr.desc':
    'Des investissements qui contribuent à un objectif environnemental ou social sans nuire de façon importante aux autres, selon le règlement (UE) 2019/2088.',
  'inv.test.S2.pai': 'La prise en compte des principales incidences négatives',
  'inv.test.S2.pai.desc':
    'Le fonds mesure et réduit ses effets négatifs les plus importants sur l’environnement et la société.',
  'inv.test.S2.share': 'Part minimale du fonds',
  'inv.test.S2.share.value': 'Au moins {{n}} %',
  'inv.test.S2.share.choose': 'Choisir',
  'inv.test.S2.topics': 'Sur quels sujets ?',
  'inv.test.S2.topic.climate': 'Climat et environnement',
  'inv.test.S2.topic.social': 'Questions sociales et de personnel, droits humains',
  'inv.test.S2.topic.anti_corruption': 'Lutte contre la corruption',
  'inv.test.S2.note':
    'Ces préférences sont gardées dans votre dossier et reprises pour vos prochaines souscriptions d’un ELTIF. Vous pouvez les changer depuis votre profil.',
  'inv.test.S2.error.none':
    'Choisissez au moins un critère, ou revenez à la question précédente pour répondre « Non ».',
  'inv.test.S2.error.share': 'Choisissez la part minimale.',
  'inv.test.S2.error.topic': 'Choisissez au moins un sujet.',
  // The result with a gap (states 4 a and 4 b).
  'inv.test.suitable.body.gap':
    'D’après vos réponses, ce fonds est considéré comme adapté à votre situation, sauf sur un point : vos préférences en matière de durabilité.',
  'inv.test.sustainability.title': 'Vos préférences en matière de durabilité',
  'inv.test.sustainability.gap':
    'Ce fonds ne correspond pas à vos préférences en matière de durabilité',
  'inv.test.sustainability.rest': 'Le reste de l’évaluation est adapté.',
  'inv.test.sustainability.lead':
    'Pour souscrire, vous pouvez adapter vos préférences pour cette seule souscription. Elles restent inchangées dans votre dossier, et ce choix figure dans votre déclaration d’adéquation.',
  'inv.test.sustainability.adapt':
    'J’adapte mes préférences en matière de durabilité pour cette souscription : je souhaite investir dans ce fonds, même s’il ne correspond pas à ces préférences.',
  'inv.test.sustainability.locked': 'Cochez la case sur la durabilité pour continuer',
  'inv.test.sustainability.wait':
    'Vous pourrez continuer votre souscription une fois la case sur la durabilité cochée, plus haut. Ce résultat repose sur vos réponses\u00a0: ce n’est pas un conseil, et 1vest ne vous recommande pas ce fonds.',
  'inv.test.funds.back': 'Revenir aux fonds',
  // #1110 (D1 (suite) v37 `DurabiliteSuite`, B1 to B5): the ELTIF assessment's card in « Mon
  // dossier investisseur », and changing one's preferences there.
  'inv.dossier.eltif': 'Évaluation de l’adéquation, ELTIF',
  'inv.dossier.eltif.result.appropriate': 'Adapté',
  'inv.dossier.eltif.result.appropriate.for': 'Adapté, pour {{fund}}',
  'inv.dossier.eltif.result.warning': 'Avec une mise en garde, acceptée par vous',
  'inv.dossier.eltif.result.warning.for':
    'Avec une mise en garde, acceptée par vous, pour {{fund}}',
  'inv.dossier.eltif.preferences': 'Préférences en matière de durabilité',
  'inv.dossier.eltif.preferences.none': 'Aucune préférence',
  'inv.dossier.eltif.preferences.taxonomy':
    'Au moins {{n}} % d’activités durables sur le plan environnemental (taxonomie européenne).',
  'inv.dossier.eltif.preferences.sfdr':
    'Au moins {{n}} % d’investissements durables (règlement SFDR).',
  'inv.dossier.eltif.preferences.pai':
    'Prise en compte des principales incidences négatives\u00a0: {{topics}}.',
  'inv.dossier.eltif.topic.climate': 'climat et environnement',
  'inv.dossier.eltif.topic.social': 'questions sociales et de personnel, droits humains',
  'inv.dossier.eltif.topic.anti_corruption': 'lutte contre la corruption',
  'inv.dossier.eltif.answered': 'Répondu par vous le\u00a0{{date}}',
  'inv.dossier.eltif.changed': 'Modifié par vous le\u00a0{{date}} à\u00a0{{time}}',
  'inv.dossier.eltif.edit': 'Modifier mes préférences',
  'inv.prefs.S1':
    'Souhaitez-vous que vos placements dans un ELTIF respectent des préférences en matière de durabilité ?',
  'inv.prefs.S1.yes.desc': 'Vous les choisissez ci-dessous.',
  'inv.prefs.S2': 'Quels critères vos placements doivent-ils respecter ?',
  'inv.prefs.note':
    'Vos préférences valent pour vos prochaines souscriptions d’un ELTIF. Une souscription déjà envoyée en signature garde sa déclaration d’adéquation ; une souscription commencée et pas encore envoyée en signature établit de nouveau son résultat avec vos nouvelles préférences.',
  'inv.prefs.save': 'Enregistrer mes préférences',
  'inv.prefs.error.none':
    'Choisissez au moins un critère, ou répondez « Non » à la question précédente.',
  'inv.prefs.failed': 'Vos préférences n’ont pas pu être enregistrées. Réessayez.',
  'inv.prefs.saved': 'Vos préférences en matière de durabilité sont enregistrées.',
} as const

export const investorSustainabilityEn: Record<keyof typeof investorSustainabilityFr, string> = {
  'inv.test.part.sustainability': 'Sustainability',
  'inv.test.parts.title.eltif': 'The four parts',
  'inv.test.why.law.eltif':
    'The law requires 1vest to check that this fund is suitable for your situation: your knowledge, your experience, your financial situation, your objectives and your sustainability preferences. There is no trick.',
  'inv.test.why.advice.eltif':
    '1vest gives no advice and recommends no fund. The result is given to you in a suitability statement.',
  'inv.test.S1': 'Do you want this investment to meet sustainability preferences?',
  'inv.test.S1.help':
    'These are environmental, social and governance criteria set by European regulations: a share of sustainable activities, a share of sustainable investments, or the consideration of principal adverse impacts. Your answer does not prevent you from subscribing.',
  'inv.test.S1.no': 'No, I have no sustainability preference',
  'inv.test.S1.yes': 'Yes, I want to choose one or more criteria',
  'inv.test.S1.yes.desc': 'You choose them in the next question.',
  'inv.test.S2': 'Which criteria must this investment meet?',
  'inv.test.S2.help': 'You may choose several: the fund will have to meet each of them.',
  'inv.test.S2.taxonomy': 'A minimum share of environmentally sustainable activities (EU taxonomy)',
  'inv.test.S2.taxonomy.desc':
    'Activities that substantially contribute to an environmental objective, under Regulation (EU) 2020/852.',
  'inv.test.S2.sfdr': 'A minimum share of sustainable investments (SFDR)',
  'inv.test.S2.sfdr.desc':
    'Investments that contribute to an environmental or social objective without significantly harming the others, under Regulation (EU) 2019/2088.',
  'inv.test.S2.pai': 'Consideration of principal adverse impacts',
  'inv.test.S2.pai.desc':
    'The fund measures and reduces its most significant negative effects on the environment and society.',
  'inv.test.S2.share': 'Minimum share of the fund',
  'inv.test.S2.share.value': 'At least {{n}} %',
  'inv.test.S2.share.choose': 'Choose',
  'inv.test.S2.topics': 'On which topics?',
  'inv.test.S2.topic.climate': 'Climate and environment',
  'inv.test.S2.topic.social': 'Social and employee matters, human rights',
  'inv.test.S2.topic.anti_corruption': 'Anti-corruption and anti-bribery',
  'inv.test.S2.note':
    'These preferences are kept in your file and reused for your next ELTIF subscriptions. You can change them from your profile.',
  'inv.test.S2.error.none':
    'Choose at least one criterion, or go back to the previous question to answer “No”.',
  'inv.test.S2.error.share': 'Choose the minimum share.',
  'inv.test.S2.error.topic': 'Choose at least one topic.',
  'inv.test.suitable.body.gap':
    'Based on your answers, this fund is considered suitable for your situation, except on one point: your sustainability preferences.',
  'inv.test.sustainability.title': 'Your sustainability preferences',
  'inv.test.sustainability.gap': 'This fund does not match your sustainability preferences',
  'inv.test.sustainability.rest': 'The rest of the assessment is suitable.',
  'inv.test.sustainability.lead':
    'To subscribe, you may adapt your preferences for this subscription only. They stay unchanged in your file, and this choice appears in your suitability statement.',
  'inv.test.sustainability.adapt':
    'I adapt my sustainability preferences for this subscription: I want to invest in this fund, even though it does not match these preferences.',
  'inv.test.sustainability.locked': 'Tick the sustainability box to continue',
  'inv.test.sustainability.wait':
    'You can continue your subscription once you tick the sustainability box above. This result rests on your answers: it is not advice, and 1vest does not recommend this fund.',
  'inv.test.funds.back': 'Back to the funds',
  'inv.dossier.eltif': 'Suitability assessment, ELTIF',
  'inv.dossier.eltif.result.appropriate': 'Suitable',
  'inv.dossier.eltif.result.appropriate.for': 'Suitable, for {{fund}}',
  'inv.dossier.eltif.result.warning': 'With a warning, accepted by you',
  'inv.dossier.eltif.result.warning.for': 'With a warning, accepted by you, for {{fund}}',
  'inv.dossier.eltif.preferences': 'Sustainability preferences',
  'inv.dossier.eltif.preferences.none': 'No preference',
  'inv.dossier.eltif.preferences.taxonomy':
    'At least {{n}} % environmentally sustainable activities (EU taxonomy).',
  'inv.dossier.eltif.preferences.sfdr': 'At least {{n}} % sustainable investments (SFDR).',
  'inv.dossier.eltif.preferences.pai': 'Consideration of principal adverse impacts: {{topics}}.',
  'inv.dossier.eltif.topic.climate': 'climate and environment',
  'inv.dossier.eltif.topic.social': 'social and employee matters, human rights',
  'inv.dossier.eltif.topic.anti_corruption': 'anti-corruption and anti-bribery',
  'inv.dossier.eltif.answered': 'Answered by you on {{date}}',
  'inv.dossier.eltif.changed': 'Changed by you on {{date}} at {{time}}',
  'inv.dossier.eltif.edit': 'Change my preferences',
  'inv.prefs.S1': 'Do you want your ELTIF investments to meet sustainability preferences?',
  'inv.prefs.S1.yes.desc': 'You choose them below.',
  'inv.prefs.S2': 'Which criteria must your investments meet?',
  'inv.prefs.note':
    'Your preferences apply to your next ELTIF subscriptions. A subscription already sent for signature keeps its suitability statement; a subscription started and not yet sent for signature has its result issued again with your new preferences.',
  'inv.prefs.save': 'Save my preferences',
  'inv.prefs.error.none': 'Choose at least one criterion, or answer “No” to the previous question.',
  'inv.prefs.failed': 'Your preferences could not be saved. Please try again.',
  'inv.prefs.saved': 'Your sustainability preferences are saved.',
}
