/**
 * PAR-71 « Dossier de rendez-vous », its page (#437 step 3): D2 v153 (« PAR-71 · Dossier de
 * rendez-vous »), v163 (`PAR-71-regenerer`), v164 (`PAR-71-etats`, `PAR-71-etats-suite`). The
 * PDF's own words are in `meeting-pack.ts`.
 */
export const meetingPackPageFr = {
  'partner.par71.crumb': 'Préparer un rendez-vous',
  'partner.par71.intro':
    'L’assistante assemble le document à partir des données du jour. Vous relisez, modifiez chaque texte, puis validez avant tout envoi.',
  'partner.par71.regenerate': 'Régénérer avec les données du jour',
  'partner.par71.assembled_at': 'Assemblé le {{date}} à {{time}}',
  'partner.par71.meeting': 'Le rendez-vous',
  'partner.par71.meeting.for': 'Client ou foyer',
  'partner.par71.meeting.locked':
    'Fixé par l’assemblage. Pour un autre client, préparez le dossier depuis sa fiche.',
  'partner.par71.meeting.purpose': 'Objet du rendez-vous',
  'partner.par71.meeting.purpose.choose': 'Choisir un objet',
  'partner.par71.meeting.purpose_text': 'Précisez l’objet',
  'partner.par71.meeting.purpose_text.help':
    'Repris en titre du dossier et transmis à l’assistante. {{n}} caractères sur {{max}}.',
  'partner.par71.meeting.funds': 'Fonds à présenter',
  'partner.par71.meeting.optional': '(facultatif)',
  'partner.par71.meeting.funds.help':
    'Trois au plus. Chacun a sa section « Fonds présenté », dans l’ordre de la liste.',
  'partner.par71.meeting.funds.none':
    'Aucun fonds de la convention du cabinet n’est ouvert à la souscription aujourd’hui.',
  'partner.par71.meeting.date': 'Date du rendez-vous',
  'partner.par71.meeting.date.help.empty':
    'Laissée vide, ce sera le jour où vous cochez « J’ai relu ce document ». Elle date la revue annuelle et la couverture du dossier.',
  'partner.par71.meeting.date.help.read':
    'Le jour de votre relecture. Changez-la si le rendez-vous a lieu un autre jour.',
  'partner.par71.meeting.date.help.follows':
    'Le rendez-vous a eu lieu le {{date}}. La revue annuelle de {{name}} suit cette date.',
  'partner.par71.meeting.date.help.own':
    'La revue annuelle de {{name}} a sa propre date, modifiée dans sa fiche.',
  'partner.par71.meeting.date.help.other':
    'Le rendez-vous a eu lieu le {{date}}. La revue annuelle, si vous l’enregistrez, et la couverture du dossier prendront cette date.',
  'partner.par71.meeting.date.other_year':
    'La revue annuelle {{year}} de {{name}} suit cette date et reste en {{year}}. Choisissez un jour de {{year}}, ou modifiez d’abord la revue dans {{link}}.',
  'partner.par71.meeting.date.other_year.link': 'sa fiche',
  'partner.par71.meeting.date.future':
    'Le rendez-vous ne peut pas être daté après aujourd’hui. Revenez changer la date une fois le rendez-vous passé.',
  'partner.par71.meeting.date.moved':
    'Date changée. La revue annuelle de {{name}} est au {{date}}.',
  'partner.par71.prepare': 'Préparer le dossier',
  'partner.par71.prepare.note':
    'Choisissez d’abord l’objet du rendez-vous. L’assistante assemble ensuite le dossier avec les données du jour.',
  'partner.par71.prepare.empty': 'Le contenu et l’aperçu du dossier s’afficheront ici.',
  'partner.par71.prepare.purpose_text': 'Précisez l’objet du rendez-vous pour préparer le dossier.',
  'partner.par71.assembling': 'Assemblage du dossier…',
  'partner.par71.assembling.text':
    'L’assistante rassemble les positions de {{name}}, son dossier et les données des fonds, avec leurs dates.',
  'partner.par71.failed.first': 'Le dossier n’a pas pu être assemblé.',
  'partner.par71.failed.first.text': 'Aucun dossier n’a été créé. Réessayez dans un moment.',
  'partner.par71.failed.again': 'Le dossier n’a pas pu être régénéré.',
  'partner.par71.failed.again.text':
    'Il est resté tel qu’il était, assemblé le {{date}} à {{time}}. Vos textes n’ont pas changé.',
  'partner.par71.retry': 'Réessayer',
  'partner.par71.cap': 'Vous avez préparé 10 dossiers aujourd’hui, le maximum de la démonstration.',
  'partner.par71.cap.text':
    'Vous pourrez en préparer de nouveau demain. Les dossiers déjà préparés restent ouverts, modifiables et exportables.',
  'partner.par71.unavailable': 'L’assistante n’est pas disponible pour le moment.',
  'partner.par71.unavailable.text':
    'Le dossier ne peut pas être assemblé. Réessayez plus tard ; le reste de votre espace fonctionne.',
  'partner.par71.changed': 'Le rendez-vous a changé depuis l’assemblage.',
  'partner.par71.changed.text':
    'Régénérez le dossier pour en tenir compte. D’ici là, l’export et le partage ne sont pas disponibles.',
  'partner.par71.regen.short': 'Régénérer',
  'partner.par71.regen.title': 'Régénérer le dossier avec les données du jour ?',
  'partner.par71.regen.lead':
    'Les chiffres, les graphiques et les mentions sont relus avec les données du jour. Le rendez-vous, les sections retenues et leur ordre ne changent pas.',
  'partner.par71.regen.kept': 'Gardés tels quels :',
  'partner.par71.regen.kept.none': 'aucun texte écrit ou modifié par vous.',
  'partner.par71.regen.proposed': 'Proposés à nouveau par l’assistante :',
  'partner.par71.regen.proposed.none': 'aucun texte.',
  'partner.par71.regen.foot':
    'Vous relirez le dossier avant de l’exporter ou de le partager. Un dossier déjà partagé avec {{name}} reste tel qu’il a été reçu.',
  'partner.par71.regen.foot.f':
    'Vous relirez le dossier avant de l’exporter ou de le partager. Un dossier déjà partagé avec {{name}} reste tel qu’elle l’a reçu.',
  'partner.par71.regen.foot.m':
    'Vous relirez le dossier avant de l’exporter ou de le partager. Un dossier déjà partagé avec {{name}} reste tel qu’il l’a reçu.',
  'partner.par71.regen.cancel': 'Annuler',
  'partner.par71.positions': 'Le dossier doit être régénéré.',
  'partner.par71.positions.household':
    'Depuis son assemblage, le foyer a changé ou a pu changer : un membre entré ou sorti, un souscripteur changé, des ordres directs montrés ou masqués au cabinet. Régénérez-le pour qu’il reprenne les positions du jour. D’ici là, il ne peut être ni relu, ni exporté, ni partagé.',
  'partner.par71.positions.client':
    'Depuis son assemblage, les positions du client ont changé ou ont pu changer : un souscripteur changé, des ordres directs montrés ou masqués au cabinet. Régénérez-le pour qu’il reprenne les positions du jour. D’ici là, il ne peut être ni relu, ni exporté, ni partagé.',
  'partner.par71.positions.both.household':
    'Le rendez-vous a changé depuis l’assemblage, et le foyer a changé ou a pu changer : un membre entré ou sorti, un souscripteur changé, des ordres directs montrés ou masqués au cabinet. Régénérez-le pour qu’il reprenne les positions du jour. D’ici là, il ne peut être ni relu, ni exporté, ni partagé.',
  'partner.par71.positions.both.client':
    'Le rendez-vous a changé depuis l’assemblage, et les positions du client ont changé ou ont pu changer : un souscripteur changé, des ordres directs montrés ou masqués au cabinet. Régénérez-le pour qu’il reprenne les positions du jour. D’ici là, il ne peut être ni relu, ni exporté, ni partagé.',
  'partner.par71.regen.done': 'Dossier régénéré avec les données du {{date}}.',
  'partner.par71.regen.unticked': 'Décoché par la régénération.',
  'partner.par71.badge.reread': 'Votre texte gardé, à relire',
  'partner.par71.badge.proposed': 'Proposé à nouveau',
  'partner.par71.badge.figures': 'Chiffres relus',
  'partner.par71.badge.off': 'Non retenue',
  'partner.par71.stale': 'Votre texte a été écrit avec les chiffres du {{date}}.',
  'partner.par71.stale.text':
    'Les chiffres de cette section ont été relus. Vérifiez que votre texte dit toujours vrai, ou effacez-le pour que l’assistante en propose un nouveau.',
  'partner.par71.content.label': 'Contenu du dossier',
  'partner.par71.content.title': 'Contenu',
  'partner.par71.content.hint':
    'Proposé par l’assistante. Cochez ce que vous gardez, puis ordonnez.',
  'partner.par71.note': 'Mot du conseiller',
  'partner.par71.note.ai': 'Brouillon proposé par l’assistante, à modifier librement.',
  'partner.par71.note.hand': 'Écrit par vous, gardé tel quel.',
  'partner.par71.edit': 'Modifier le texte',
  'partner.par71.edit.label': 'Texte de « {{section}} »',
  'partner.par71.edit.help':
    'Les chiffres de la section restent ceux des données. Votre texte les accompagne.',
  'partner.par71.edit.save': 'Enregistrer',
  'partner.par71.edit.cancel': 'Annuler',
  'partner.par71.edit.clear': 'Effacer le texte',
  'partner.par71.cleared':
    'Aucun texte : la section ne montre que ses chiffres. À la prochaine régénération, l’assistante en proposera un.',
  'partner.par71.preview.page': 'Aperçu de la page {{n}}',
  'partner.par71.why': 'Nécessaire avant l’export ou le partage.',
  'partner.par71.failed.write': 'La modification n’a pas pu être enregistrée. Réessayez.',
  'partner.par71.failed.version':
    'Le dossier a changé pendant votre lecture. Relisez-le, puis cochez de nouveau « J’ai relu ce document ».',
  'partner.par71.failed.share': 'Le dossier n’a pas pu être partagé. Réessayez dans un moment.',
  'partner.par71.shared.f': 'Dossier partagé avec {{name}}',
  'partner.par71.shared.m': 'Dossier partagé avec {{name}}',
  'partner.par71.shared.text.f':
    'Il est rangé dans ses documents, et elle est prévenue qu’un nouveau document l’attend. Le partage est inscrit dans son historique, à votre nom.',
  'partner.par71.shared.text.m':
    'Il est rangé dans ses documents, et il est prévenu qu’un nouveau document l’attend. Le partage est inscrit dans son historique, à votre nom.',
  'partner.par71.share.title': 'Partager le dossier du {{name}}',
  'partner.par71.share.title.of': 'Partager le dossier de {{name}}',
  'partner.par71.share.title.of.elided': 'Partager le dossier d’{{name}}',
  'partner.par71.share.title.unnamed': 'Partager le dossier du foyer de {{name}}',
  'partner.par71.share.title.unnamed.elided': 'Partager le dossier du foyer d’{{name}}',
  'partner.par71.share.lead':
    'Rien n’est partagé tant que vous ne choisissez personne. Le dossier va dans l’espace de chaque membre choisi.',
  'partner.par71.share.legend': 'Avec qui le partager ?',
  'partner.par71.share.legend.hint': 'Les membres du foyer qui détiennent des parts à leur nom',
  'partner.par71.share.own': 'Parts à son nom · le reçoit dans son espace',
  'partner.par71.share.both': 'Parts à son nom et par {{companies}} · le reçoit dans son espace',
  'partner.par71.share.through.f':
    'Cliente par {{companies}} seulement : un dossier de foyer ne va jamais dans les documents d’une société.',
  'partner.par71.share.through.m':
    'Client par {{companies}} seulement : un dossier de foyer ne va jamais dans les documents d’une société.',
  'partner.par71.share.warn.none': 'Chaque membre choisi verra tout le dossier,',
  'partner.par71.share.warn.one': '{{names}} verra tout le dossier,',
  'partner.par71.share.warn.many': '{{names}} verront chacun tout le dossier,',
  'partner.par71.share.warn.other': 'y compris les parts et les montants de l’autre.',
  'partner.par71.share.warn.others': 'y compris les parts et les montants des autres.',
  'partner.par71.share.warn.household':
    'y compris les parts et les montants des autres membres du foyer.',
  'partner.par71.share.warn.companies':
    'y compris les parts et les montants des autres membres du foyer et de leurs sociétés.',
  'partner.par71.share.pick': 'Cochez au moins un membre pour partager.',
  'partner.par71.share.nobody':
    'Personne à qui le partager : aucun membre du foyer ne détient de parts à son nom, et un dossier de foyer ne va jamais dans les documents d’une société. Exportez-le en PDF pour le remettre en rendez-vous.',
  'partner.par71.share.cancel': 'Annuler',
  'partner.par71.share.go': 'Partager',
  'partner.par71.share.go.with': 'Partager avec {{name}}',
  'partner.par71.share.former.lead.f':
    'Le dossier va dans son espace, et elle est prévenue qu’un nouveau document l’attend.',
  'partner.par71.share.former.lead.m':
    'Le dossier va dans son espace, et il est prévenu qu’un nouveau document l’attend.',
  'partner.par71.share.former.one.f':
    'y compris les parts et les montants {{companies}}, à laquelle elle n’est plus liée.',
  'partner.par71.share.former.one.m':
    'y compris les parts et les montants {{companies}}, à laquelle il n’est plus lié.',
  'partner.par71.share.former.many.f':
    'y compris les parts et les montants {{companies}}, auxquelles elle n’est plus liée.',
  'partner.par71.share.former.many.m':
    'y compris les parts et les montants {{companies}}, auxquelles il n’est plus lié.',
  'partner.par71.share.go.n.one': 'Partager avec {{count}} membre',
  'partner.par71.share.go.n.many': 'Partager avec {{count}} membres',
  'partner.par71.share.refused': 'Rien n’a été partagé.',
  'partner.par71.share.refused.text':
    'Le foyer a changé depuis l’assemblage : le dossier doit être régénéré avant d’être partagé. Vous choisirez ensuite parmi les membres du foyer d’aujourd’hui.',
  'partner.par71.share.close': 'Fermer',
  'partner.par71.shared.household': 'Dossier du {{household}} partagé avec {{names}}',
  'partner.par71.shared.household.of': 'Dossier de {{household}} partagé avec {{names}}',
  'partner.par71.shared.household.of.elided': 'Dossier d’{{household}} partagé avec {{names}}',
  'partner.par71.shared.household.unnamed':
    'Dossier du foyer de {{household}} partagé avec {{names}}',
  'partner.par71.shared.household.unnamed.elided':
    'Dossier du foyer d’{{household}} partagé avec {{names}}',
  'partner.par71.shared.text.two':
    'Il est rangé dans les documents de chacun, et chacun est prévenu. Chacun y voit tout le dossier, y compris les chiffres de l’autre. Le partage est inscrit dans l’historique de chacun, à votre nom.',
  'partner.par71.shared.text.many':
    'Il est rangé dans les documents de chacun, et chacun est prévenu. Chacun y voit tout le dossier, y compris les chiffres des autres. Le partage est inscrit dans l’historique de chacun, à votre nom.',
  'partner.par71.shared.text.one.household.f':
    'Il est rangé dans ses documents, et elle est prévenue. Elle y voit tout le dossier, y compris les chiffres des autres membres du foyer. Le partage est inscrit dans son historique, à votre nom.',
  'partner.par71.shared.text.one.household.m':
    'Il est rangé dans ses documents, et il est prévenu. Il y voit tout le dossier, y compris les chiffres des autres membres du foyer. Le partage est inscrit dans son historique, à votre nom.',
  'partner.par71.shared.text.one.companies.f':
    'Il est rangé dans ses documents, et elle est prévenue. Elle y voit tout le dossier, y compris les chiffres des autres membres du foyer et de leurs sociétés. Le partage est inscrit dans son historique, à votre nom.',
  'partner.par71.shared.text.one.companies.m':
    'Il est rangé dans ses documents, et il est prévenu. Il y voit tout le dossier, y compris les chiffres des autres membres du foyer et de leurs sociétés. Le partage est inscrit dans son historique, à votre nom.',
  'partner.par71.shared.text.many.household':
    'Il est rangé dans les documents de chacun, et chacun est prévenu. Chacun y voit tout le dossier, y compris les chiffres des autres membres du foyer. Le partage est inscrit dans l’historique de chacun, à votre nom.',
  'partner.par71.shared.text.many.companies':
    'Il est rangé dans les documents de chacun, et chacun est prévenu. Chacun y voit tout le dossier, y compris les chiffres des autres membres du foyer et de leurs sociétés. Le partage est inscrit dans l’historique de chacun, à votre nom.',
  'partner.par71.shared.for': 'Pour',
  'partner.par71.shared.for.value': '{{household}} : {{names}}',
  'partner.par71.shared.with': 'Partagé avec',
  'partner.par71.shared.portfolio': 'Portefeuille',
  'partner.par71.shared.former.f':
    'Il est rangé dans ses documents, et elle est prévenue. Elle y voit tout le dossier, y compris les chiffres {{companies}}. Le partage est inscrit dans son historique, à votre nom.',
  'partner.par71.shared.former.m':
    'Il est rangé dans ses documents, et il est prévenu. Il y voit tout le dossier, y compris les chiffres {{companies}}. Le partage est inscrit dans son historique, à votre nom.',
  'partner.par71.shared.former.portfolio.one': '{{line}}, et {{companies}}, société du foyer',
  'partner.par71.shared.former.portfolio.many': '{{line}}, et {{companies}}, sociétés du foyer',
  'partner.par71.shared.portfolio.value': 'Par client : {{lines}}',
  'partner.par71.shared.own': '{{name}} en nom propre',
  'partner.par71.shared.through': '{{name}} par {{companies}}',
  'partner.par71.shared.both': '{{name}} en nom propre et par {{companies}}',
  'partner.par71.list.title': 'Dossiers de rendez-vous',
  'partner.par71.list.prepare': 'Préparer un rendez-vous',
  'partner.par71.list.none': 'Aucun dossier pour l’instant.',
  'partner.par71.list.with': '{{purpose}} : {{funds}}',
  'partner.par71.list.meta': 'Assemblé le {{date}} à {{time}} · par {{name}}',
  'partner.par71.list.shared': 'Partagé le {{date}}',
  'partner.par71.list.regenerate': 'À régénérer',
  'partner.par71.list.draft': 'Brouillon',
  'partner.par71.shared.back': 'Retour à la fiche client',
  'partner.par71.shared.back.household': 'Retour à la fiche du foyer',
  'partner.par71.shared.reopen': 'Rouvrir le dossier',
  'partner.par71.review.title': 'Dossier validé',
  'partner.par71.review.badge': 'Partagé avec {{name}}',
  'partner.par71.review.text':
    'Le rendez-vous du {{date}} peut compter comme la revue annuelle de {{name}}.',
  'partner.par71.review.record': 'Enregistrer comme revue annuelle',
  'partner.par71.review.later': 'Pas maintenant',
  'partner.par71.review.foot':
    'Résultat « Revue faite », canal « Rendez-vous », le dossier joint comme compte rendu. Vous pouvez le modifier ensuite.',
  'partner.par71.review.file': 'Dossier de rendez-vous.pdf',
  'partner.par71.review.failed': 'La revue n’a pas pu être enregistrée. Réessayez dans un instant.',
  'partner.par71.review.foot.date':
    'Résultat « Revue faite », canal « Rendez-vous », à la date du rendez-vous, le dossier joint comme compte rendu. Pour une autre date, changez « Date du rendez-vous » plus haut. Vous pourrez la modifier ensuite.',
  'partner.par71.figures.note':
    'Les chiffres viennent des données de vos clients et des fonds, avec leurs dates. Aucune projection de performance ni recommandation n’est générée. La section « Fonds présenté » porte toujours les mentions de risque.',
  'partner.par71.regen.kept.text.one': 'votre texte, écrit ou modifié par vous ({{names}}).',
  'partner.par71.regen.kept.text.many':
    'vos {{count}} textes, écrits ou modifiés par vous ({{names}}).',
  'partner.par71.regen.proposed.text.one': 'le texte que vous n’avez pas modifié.',
  'partner.par71.regen.proposed.text.many': 'les {{count}} textes que vous n’avez pas modifiés.',
  'partner.par71.regen.name.note': '« Mot du conseiller »',
  'partner.par71.regen.name.section': 'commentaire de « {{section}} »',
  'partner.par71.regen.done.kept.one': 'Votre texte est gardé',
  'partner.par71.regen.done.kept.many': 'Vos {{count}} textes sont gardés',
  'partner.par71.regen.done.kept.none': 'Aucun texte de vous n’était à garder',
  'partner.par71.regen.done.proposed.one': '{{count}} texte de l’assistante est proposé à nouveau',
  'partner.par71.regen.done.proposed.many':
    '{{count}} textes de l’assistante sont proposés à nouveau',
  'partner.par71.regen.done.proposed.none': 'aucun texte de l’assistante n’est proposé à nouveau',
  'partner.par71.regen.done.text':
    '{{kept}}, {{proposed}}, les chiffres sont relus. Relisez le dossier, puis cochez « J’ai relu ce document » avant de l’exporter ou de le partager.',
} as const

export const meetingPackPageEn: Record<keyof typeof meetingPackPageFr, string> = {
  'partner.par71.crumb': 'Prepare a meeting',
  'partner.par71.intro':
    'The assistant assembles the document from today’s data. You read it, edit each text, then validate it before anything is sent.',
  'partner.par71.regenerate': 'Regenerate with today’s data',
  'partner.par71.assembled_at': 'Assembled on {{date}} at {{time}}',
  'partner.par71.meeting': 'The meeting',
  'partner.par71.meeting.for': 'Client or household',
  'partner.par71.meeting.locked':
    'Set by the assembly. For another client, prepare the pack from their file.',
  'partner.par71.meeting.purpose': 'Purpose of the meeting',
  'partner.par71.meeting.purpose.choose': 'Choose a purpose',
  'partner.par71.meeting.purpose_text': 'Specify the purpose',
  'partner.par71.meeting.purpose_text.help':
    'Used as the pack’s title and given to the assistant. {{n}} characters of {{max}}.',
  'partner.par71.meeting.funds': 'Funds to present',
  'partner.par71.meeting.optional': '(optional)',
  'partner.par71.meeting.funds.help':
    'Three at most. Each has its own “Fund presented” section, in the list’s order.',
  'partner.par71.meeting.funds.none':
    'No fund of the firm’s agreement is open for subscription today.',
  'partner.par71.meeting.date': 'Date of the meeting',
  'partner.par71.meeting.date.help.empty':
    'Left empty, it will be the day you tick “I have read this document”. It dates the annual review and the pack’s cover.',
  'partner.par71.meeting.date.help.read':
    'The day you read it. Change it if the meeting takes place another day.',
  'partner.par71.meeting.date.help.follows':
    'The meeting took place on {{date}}. The annual review of {{name}} follows this date.',
  'partner.par71.meeting.date.help.own':
    'The annual review of {{name}} has its own date, changed in their file.',
  'partner.par71.meeting.date.help.other':
    'The meeting took place on {{date}}. The annual review, if you record it, and the pack’s cover will take this date.',
  'partner.par71.meeting.date.other_year':
    'The {{year}} annual review of {{name}} follows this date and stays in {{year}}. Choose a day in {{year}}, or first change the review in {{link}}.',
  'partner.par71.meeting.date.other_year.link': 'their file',
  'partner.par71.meeting.date.future':
    'The meeting cannot be dated after today. Come back to change the date once the meeting has taken place.',
  'partner.par71.meeting.date.moved': 'Date changed. The annual review of {{name}} is on {{date}}.',
  'partner.par71.prepare': 'Prepare the pack',
  'partner.par71.prepare.note':
    'First choose the purpose of the meeting. The assistant then assembles the pack with today’s data.',
  'partner.par71.prepare.empty': 'The pack’s content and preview will show here.',
  'partner.par71.prepare.purpose_text': 'Specify the purpose of the meeting to prepare the pack.',
  'partner.par71.assembling': 'Assembling the pack…',
  'partner.par71.assembling.text':
    'The assistant is gathering {{name}}’s positions, file and fund data, with their dates.',
  'partner.par71.failed.first': 'The pack could not be assembled.',
  'partner.par71.failed.first.text': 'No pack was created. Try again in a moment.',
  'partner.par71.failed.again': 'The pack could not be regenerated.',
  'partner.par71.failed.again.text':
    'It stayed as it was, assembled on {{date}} at {{time}}. Your texts did not change.',
  'partner.par71.retry': 'Try again',
  'partner.par71.cap': 'You have prepared 10 packs today, the demonstration’s maximum.',
  'partner.par71.cap.text':
    'You can prepare more tomorrow. The packs already prepared stay open, editable and exportable.',
  'partner.par71.unavailable': 'The assistant is not available at the moment.',
  'partner.par71.unavailable.text':
    'The pack cannot be assembled. Try again later; the rest of your space works.',
  'partner.par71.changed': 'The meeting has changed since the assembly.',
  'partner.par71.changed.text':
    'Regenerate the pack to take it into account. Until then, export and sharing are not available.',
  'partner.par71.regen.short': 'Regenerate',
  'partner.par71.regen.title': 'Regenerate the pack with today’s data?',
  'partner.par71.regen.lead':
    'Figures, charts and statements are read again with today’s data. The meeting, the sections kept and their order do not change.',
  'partner.par71.regen.kept': 'Kept as they are:',
  'partner.par71.regen.kept.none': 'no text written or edited by you.',
  'partner.par71.regen.proposed': 'Proposed again by the assistant:',
  'partner.par71.regen.proposed.none': 'no text.',
  'partner.par71.regen.foot':
    'You will read the pack before exporting or sharing it. A pack already shared with {{name}} stays as it was received.',
  'partner.par71.regen.foot.f':
    'You will read the pack before exporting or sharing it. A pack already shared with {{name}} stays as she received it.',
  'partner.par71.regen.foot.m':
    'You will read the pack before exporting or sharing it. A pack already shared with {{name}} stays as he received it.',
  'partner.par71.regen.cancel': 'Cancel',
  'partner.par71.positions': 'The pack must be regenerated.',
  'partner.par71.positions.household':
    'Since it was assembled, the household has or may have changed: a member who joined or left, a subscriber changed, direct orders shown to or hidden from the firm. Regenerate it so that it takes today’s holdings. Until then, it cannot be read, exported or shared.',
  'partner.par71.positions.client':
    'Since it was assembled, the client’s holdings have or may have changed: a subscriber changed, direct orders shown to or hidden from the firm. Regenerate it so that it takes today’s holdings. Until then, it cannot be read, exported or shared.',
  'partner.par71.positions.both.household':
    'The meeting has changed since the assembly, and the household has or may have changed: a member who joined or left, a subscriber changed, direct orders shown to or hidden from the firm. Regenerate it so that it takes today’s holdings. Until then, it cannot be read, exported or shared.',
  'partner.par71.positions.both.client':
    'The meeting has changed since the assembly, and the client’s holdings have or may have changed: a subscriber changed, direct orders shown to or hidden from the firm. Regenerate it so that it takes today’s holdings. Until then, it cannot be read, exported or shared.',
  'partner.par71.regen.done': 'Pack regenerated with the data of {{date}}.',
  'partner.par71.regen.unticked': 'Unticked by the regeneration.',
  'partner.par71.badge.reread': 'Your text kept, to read again',
  'partner.par71.badge.proposed': 'Proposed again',
  'partner.par71.badge.figures': 'Figures read again',
  'partner.par71.badge.off': 'Not kept',
  'partner.par71.stale': 'Your text was written with the figures of {{date}}.',
  'partner.par71.stale.text':
    'This section’s figures were read again. Check that your text is still true, or clear it so the assistant proposes a new one.',
  'partner.par71.content.label': 'Content of the pack',
  'partner.par71.content.title': 'Content',
  'partner.par71.content.hint': 'Proposed by the assistant. Tick what you keep, then order.',
  'partner.par71.note': 'Adviser’s note',
  'partner.par71.note.ai': 'Draft proposed by the assistant, edit it freely.',
  'partner.par71.note.hand': 'Written by you, kept as it is.',
  'partner.par71.edit': 'Edit the text',
  'partner.par71.edit.label': 'Text of “{{section}}”',
  'partner.par71.edit.help':
    'The section’s figures stay those of the data. Your text goes with them.',
  'partner.par71.edit.save': 'Save',
  'partner.par71.edit.cancel': 'Cancel',
  'partner.par71.edit.clear': 'Clear the text',
  'partner.par71.cleared':
    'No text: the section shows only its figures. At the next regeneration, the assistant will propose one.',
  'partner.par71.preview.page': 'Preview of page {{n}}',
  'partner.par71.why': 'Required before export or sharing.',
  'partner.par71.failed.write': 'The change could not be saved. Try again.',
  'partner.par71.failed.version':
    'The pack changed while you were reading it. Read it again, then tick “I have read this document” again.',
  'partner.par71.failed.share': 'The pack could not be shared. Try again in a moment.',
  'partner.par71.shared.f': 'Pack shared with {{name}}',
  'partner.par71.shared.m': 'Pack shared with {{name}}',
  'partner.par71.shared.text.f':
    'It is filed in her documents, and she is told a new document awaits her. The sharing is recorded in her history, in your name.',
  'partner.par71.shared.text.m':
    'It is filed in his documents, and he is told a new document awaits him. The sharing is recorded in his history, in your name.',
  'partner.par71.share.title': 'Share the pack of the {{name}}',
  'partner.par71.share.title.of': 'Share the pack of {{name}}',
  'partner.par71.share.title.of.elided': 'Share the pack of {{name}}',
  'partner.par71.share.title.unnamed': 'Share the pack of {{name}}’s household',
  'partner.par71.share.title.unnamed.elided': 'Share the pack of {{name}}’s household',
  'partner.par71.share.lead':
    'Nothing is shared until you choose someone. The pack goes to the space of each member chosen.',
  'partner.par71.share.legend': 'Share it with whom?',
  'partner.par71.share.legend.hint': 'The household’s members who hold units in their own name',
  'partner.par71.share.own': 'Units in their own name · receives it in their space',
  'partner.par71.share.both':
    'Units in their own name and through {{companies}} · receives it in their space',
  'partner.par71.share.through.f':
    'A client through {{companies}} only: a household’s pack never goes to a company’s documents.',
  'partner.par71.share.through.m':
    'A client through {{companies}} only: a household’s pack never goes to a company’s documents.',
  'partner.par71.share.warn.none': 'Each member chosen will see the whole pack,',
  'partner.par71.share.warn.one': '{{names}} will see the whole pack,',
  'partner.par71.share.warn.many': '{{names}} will each see the whole pack,',
  'partner.par71.share.warn.other': 'including the other’s units and amounts.',
  'partner.par71.share.warn.others': 'including the others’ units and amounts.',
  'partner.par71.share.warn.household':
    'including the units and amounts of the household’s other members.',
  'partner.par71.share.warn.companies':
    'including the units and amounts of the household’s other members and their companies.',
  'partner.par71.share.pick': 'Tick at least one member to share.',
  'partner.par71.share.nobody':
    'No one to share it with: no member of the household holds units in their own name, and a household’s pack never goes into a company’s documents. Export it as a PDF to hand it over at the meeting.',
  'partner.par71.share.cancel': 'Cancel',
  'partner.par71.share.go': 'Share',
  'partner.par71.share.go.with': 'Share with {{name}}',
  'partner.par71.share.former.lead.f':
    'The pack goes into her space, and she is told a new document awaits her.',
  'partner.par71.share.former.lead.m':
    'The pack goes into his space, and he is told a new document awaits him.',
  'partner.par71.share.former.one.f':
    'including the units and amounts {{companies}}, to which she is no longer linked.',
  'partner.par71.share.former.one.m':
    'including the units and amounts {{companies}}, to which he is no longer linked.',
  'partner.par71.share.former.many.f':
    'including the units and amounts {{companies}}, to which she is no longer linked.',
  'partner.par71.share.former.many.m':
    'including the units and amounts {{companies}}, to which he is no longer linked.',
  'partner.par71.share.go.n.one': 'Share with {{count}} member',
  'partner.par71.share.go.n.many': 'Share with {{count}} members',
  'partner.par71.share.refused': 'Nothing was shared.',
  'partner.par71.share.refused.text':
    'The household has changed since the assembly: the pack must be regenerated before it is shared. You will then choose among today’s members of the household.',
  'partner.par71.share.close': 'Close',
  'partner.par71.shared.household': 'Pack of the {{household}} shared with {{names}}',
  'partner.par71.shared.household.of': 'Pack of {{household}} shared with {{names}}',
  'partner.par71.shared.household.of.elided': 'Pack of {{household}} shared with {{names}}',
  'partner.par71.shared.household.unnamed':
    'Pack of {{household}}’s household shared with {{names}}',
  'partner.par71.shared.household.unnamed.elided':
    'Pack of {{household}}’s household shared with {{names}}',
  'partner.par71.shared.text.two':
    'It is filed in the documents of each, and each is told. Each sees the whole pack, including the other’s figures. The sharing is written in the history of each, in your name.',
  'partner.par71.shared.text.many':
    'It is filed in the documents of each, and each is told. Each sees the whole pack, including the others’ figures. The sharing is written in the history of each, in your name.',
  'partner.par71.shared.text.one.household.f':
    'It is filed in her documents, and she is told. She sees the whole pack, including the figures of the household’s other members. The sharing is recorded in her history, in your name.',
  'partner.par71.shared.text.one.household.m':
    'It is filed in his documents, and he is told. He sees the whole pack, including the figures of the household’s other members. The sharing is recorded in his history, in your name.',
  'partner.par71.shared.text.one.companies.f':
    'It is filed in her documents, and she is told. She sees the whole pack, including the figures of the household’s other members and their companies. The sharing is recorded in her history, in your name.',
  'partner.par71.shared.text.one.companies.m':
    'It is filed in his documents, and he is told. He sees the whole pack, including the figures of the household’s other members and their companies. The sharing is recorded in his history, in your name.',
  'partner.par71.shared.text.many.household':
    'It is filed in the documents of each, and each is told. Each sees the whole pack, including the figures of the household’s other members. The sharing is written in the history of each, in your name.',
  'partner.par71.shared.text.many.companies':
    'It is filed in the documents of each, and each is told. Each sees the whole pack, including the figures of the household’s other members and their companies. The sharing is written in the history of each, in your name.',
  'partner.par71.shared.for': 'For',
  'partner.par71.shared.for.value': '{{household}}: {{names}}',
  'partner.par71.shared.with': 'Shared with',
  'partner.par71.shared.portfolio': 'Portfolio',
  'partner.par71.shared.former.f':
    'It is filed in her documents, and she is told. She sees the whole pack, including the figures {{companies}}. The sharing is written in her history, in your name.',
  'partner.par71.shared.former.m':
    'It is filed in his documents, and he is told. He sees the whole pack, including the figures {{companies}}. The sharing is written in his history, in your name.',
  'partner.par71.shared.former.portfolio.one':
    '{{line}}, and {{companies}}, a company of the household',
  'partner.par71.shared.former.portfolio.many':
    '{{line}}, and {{companies}}, companies of the household',
  'partner.par71.shared.portfolio.value': 'By client: {{lines}}',
  'partner.par71.shared.own': '{{name}} in their own name',
  'partner.par71.shared.through': '{{name}} through {{companies}}',
  'partner.par71.shared.both': '{{name}} in their own name and through {{companies}}',
  'partner.par71.list.title': 'Meeting packs',
  'partner.par71.list.prepare': 'Prepare a meeting',
  'partner.par71.list.none': 'No pack yet.',
  'partner.par71.list.with': '{{purpose}}: {{funds}}',
  'partner.par71.list.meta': 'Assembled on {{date}} at {{time}} · by {{name}}',
  'partner.par71.list.shared': 'Shared on {{date}}',
  'partner.par71.list.regenerate': 'To regenerate',
  'partner.par71.list.draft': 'Draft',
  'partner.par71.shared.back': 'Back to the client’s file',
  'partner.par71.shared.back.household': 'Back to the household’s file',
  'partner.par71.shared.reopen': 'Reopen the pack',
  'partner.par71.review.title': 'Pack validated',
  'partner.par71.review.badge': 'Shared with {{name}}',
  'partner.par71.review.text':
    'The meeting of {{date}} can count as the annual review of {{name}}.',
  'partner.par71.review.record': 'Record as annual review',
  'partner.par71.review.later': 'Not now',
  'partner.par71.review.foot':
    'Outcome “Review done”, channel “Meeting”, the pack attached as the report. You can change it afterwards.',
  'partner.par71.review.file': 'Meeting pack.pdf',
  'partner.par71.review.failed': 'The review could not be recorded. Try again in a moment.',
  'partner.par71.review.foot.date':
    'Outcome “Review done”, channel “Meeting”, on the date of the meeting, the pack attached as the report. For another date, change “Date of the meeting” above. You can change it afterwards.',
  'partner.par71.figures.note':
    'The figures come from your clients’ data and the funds’, with their dates. No performance projection or recommendation is generated. The “Fund presented” section always carries the risk statements.',
  'partner.par71.regen.kept.text.one': 'your text, written or edited by you ({{names}}).',
  'partner.par71.regen.kept.text.many':
    'your {{count}} texts, written or edited by you ({{names}}).',
  'partner.par71.regen.proposed.text.one': 'the text you did not edit.',
  'partner.par71.regen.proposed.text.many': 'the {{count}} texts you did not edit.',
  'partner.par71.regen.name.note': '“Adviser’s note”',
  'partner.par71.regen.name.section': 'commentary of “{{section}}”',
  'partner.par71.regen.done.kept.one': 'Your text is kept',
  'partner.par71.regen.done.kept.many': 'Your {{count}} texts are kept',
  'partner.par71.regen.done.kept.none': 'No text of yours was to keep',
  'partner.par71.regen.done.proposed.one': '{{count}} assistant text is proposed again',
  'partner.par71.regen.done.proposed.many': '{{count}} assistant texts are proposed again',
  'partner.par71.regen.done.proposed.none': 'no assistant text is proposed again',
  'partner.par71.regen.done.text':
    '{{kept}}, {{proposed}}, figures read again. Read the pack, then tick “I have read this document” before exporting or sharing it.',
}
