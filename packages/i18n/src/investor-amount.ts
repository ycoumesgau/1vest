// INV-52 « Montant et frais » where the client enters the order herself (D1 `Montant`,
// `MontantVirement`, `MMontant`, v236 `MontantSeuleConseillee`): her own draft, opened from « Souscrire » (INV-31). Texts as the
// frames write them; a value in braces is filled by the screen.
export const investorAmountFr = {
  'inv.amount.entry.help': 'Avant frais d’entrée. {{min}} au moins pour la part {{code}} {{of}}.',
  'inv.amount.entry.help.free': 'Avant frais d’entrée.',
  'inv.amount.entry.of': 'de {{fund}}',
  'inv.amount.entry.of.vowel': 'd’{{fund}}',
  'inv.amount.entry.below': 'Le montant est de {{min}} au moins pour la part {{code}}.',
  'inv.amount.entry.invalid': 'Saisissez un montant en euros, par exemple 20 000.',
  'inv.amount.entry.missing': 'Saisissez le montant que vous souhaitez investir.',
  'inv.amount.entry.failed': 'Le montant n’a pas été enregistré. Réessayez dans un instant.',
  'inv.amount.entry.fee.direct':
    'Le taux des frais d’entrée est fixé pour la part {{code}} en souscription directe. Vous ne pouvez pas le modifier.',
  'inv.amount.method.legend.small': 'Les frais sont les mêmes pour les deux modes.',
  'inv.amount.method.debit.desc':
    'Le total est prélevé sur votre compte une fois votre souscription validée. Vous n’avez rien à faire.',
  'inv.amount.method.transfer.desc':
    'Vous faites le virement vous-même. Les coordonnées du compte vous sont données une fois votre souscription validée.',
  'inv.amount.method.only': 'Virement.',
  'inv.amount.method.only.why': 'Le prélèvement n’est proposé que jusqu’à {{threshold}}.',
  'inv.amount.method.only.note':
    'Les coordonnées du compte vous sont données une fois votre souscription validée.',
  'inv.amount.method.failed':
    'Votre mode de règlement n’a pas été enregistré. Réessayez dans un instant.',
  'inv.amount.mandate.note':
    'Vous signerez ce mandat à la dernière étape, en même temps que votre bulletin. Il sert aussi aux règlements suivants de ce fonds, s’il y en a.',
  'inv.amount.mandate.change': 'Changer de compte',
  'inv.amount.fee.adviser':
    'Votre conseiller, {{name}}, fixe le taux de vos frais d’entrée, dans la limite de {{cap}}. Il valide votre souscription avant votre signature\u00a0: vous voyez alors le montant exact à régler.',
  'inv.amount.fee.adviser.free':
    'Votre conseiller fixe le taux de vos frais d’entrée. Il valide votre souscription avant votre signature\u00a0: vous voyez alors le montant exact à régler.',
  'inv.amount.fee.adviser.unnamed':
    'Votre conseiller fixe le taux de vos frais d’entrée, dans la limite de {{cap}}. Il valide votre souscription avant votre signature\u00a0: vous voyez alors le montant exact à régler.',
}

export const investorAmountEn: Record<keyof typeof investorAmountFr, string> = {
  'inv.amount.entry.help': 'Before entry fee. At least {{min}} for class {{code}} {{of}}.',
  'inv.amount.entry.help.free': 'Before entry fee.',
  'inv.amount.entry.of': 'of {{fund}}',
  'inv.amount.entry.of.vowel': 'of {{fund}}',
  'inv.amount.entry.below': 'The amount is at least {{min}} for class {{code}}.',
  'inv.amount.entry.invalid': 'Enter an amount in euros, for example 20,000.',
  'inv.amount.entry.missing': 'Enter the amount you wish to invest.',
  'inv.amount.entry.failed': 'The amount was not saved. Try again in a moment.',
  'inv.amount.entry.fee.direct':
    'The entry fee rate is set for class {{code}} in direct subscription. You cannot change it.',
  'inv.amount.method.legend.small': 'The fees are the same for both methods.',
  'inv.amount.method.debit.desc':
    'The total is debited from your account once your subscription is approved. You have nothing to do.',
  'inv.amount.method.transfer.desc':
    'You make the transfer yourself. The account details are given to you once your subscription is approved.',
  'inv.amount.method.only': 'Transfer.',
  'inv.amount.method.only.why': 'Direct debit is offered only up to {{threshold}}.',
  'inv.amount.method.only.note':
    'The account details are given to you once your subscription is approved.',
  'inv.amount.method.failed': 'Your payment method was not saved. Try again in a moment.',
  'inv.amount.mandate.note':
    'You will sign this mandate at the last step, together with your form. It also serves the later payments of this fund, if any.',
  'inv.amount.mandate.change': 'Change account',
  'inv.amount.fee.adviser':
    'Your adviser, {{name}}, sets the rate of your entry fee, within {{cap}}. They validate your subscription before you sign: you then see the exact amount to pay.',
  'inv.amount.fee.adviser.free':
    'Your adviser sets the rate of your entry fee. They validate your subscription before you sign: you then see the exact amount to pay.',
  'inv.amount.fee.adviser.unnamed':
    'Your adviser sets the rate of your entry fee, within {{cap}}. They validate your subscription before you sign: you then see the exact amount to pay.',
}
