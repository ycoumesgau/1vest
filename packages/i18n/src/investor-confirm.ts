// The investor portal's declarations the adviser filled for the client (#240, #183): INV-53
// (D1 `DeclarationsConseiller`). Texts as the frame writes them; a value in braces is filled by
// the screen.
export const investorConfirmFr = {
  'inv.decl.state.confirm': 'À confirmer',
  'inv.decl.filled':
    'Votre conseiller, {{name}}, a rempli ces réponses pour vous le {{date}}. Vérifiez-les : elles vous engagent, et vous seul pouvez les accepter.',
  'inv.decl.filled.piece':
    'Votre conseiller, {{name}}, a rempli ces réponses pour vous le {{date}}, d’après le justificatif qu’il a joint. Vérifiez-les\u00a0: elles vous engagent, et vous seul pouvez les accepter.',
  'inv.decl.sof.under.filed':
    'À partir de {{threshold}} investis, un justificatif de l’origine des fonds vous est demandé. Votre souscription est de {{amount}}\u00a0: aucun justificatif n’est demandé. Votre conseiller a tout de même joint un justificatif.',
  'inv.decl.sof.over.filed':
    'À partir de {{threshold}} investis, un justificatif de l’origine des fonds vous est demandé. Votre souscription est de {{amount}}\u00a0: votre conseiller l’a déjà joint, vous n’avez rien à envoyer.',
  'inv.decl.accept.filled':
    'J’ai vérifié ces réponses, j’ai lu ces déclarations et je les accepte.',
  'inv.decl.piece.by': 'Déposée par votre conseiller le\u00a0{{date}} · {{type}}',
  'inv.decl.piece.by.undated': 'Déposée par votre conseiller · {{type}}',
} as const

export const investorConfirmEn: Record<keyof typeof investorConfirmFr, string> = {
  'inv.decl.state.confirm': 'To confirm',
  'inv.decl.filled':
    'Your adviser, {{name}}, filled these answers for you on {{date}}. Check them: they bind you, and only you can accept them.',
  'inv.decl.filled.piece':
    'Your adviser, {{name}}, filled these answers for you on {{date}}, from the evidence they attached. Check them: they bind you, and only you can accept them.',
  'inv.decl.sof.under.filed':
    'From {{threshold}} invested, evidence of the source of funds is asked. Your subscription is {{amount}}: no evidence is asked. Your adviser attached evidence all the same.',
  'inv.decl.sof.over.filed':
    'From {{threshold}} invested, evidence of the source of funds is asked. Your subscription is {{amount}}: your adviser has already attached it, you have nothing to send.',
  'inv.decl.accept.filled':
    'I have checked these answers, read these declarations and I accept them.',
  'inv.decl.piece.by': 'Filed by your adviser on {{date}} · {{type}}',
  'inv.decl.piece.by.undated': 'Filed by your adviser · {{type}}',
}
