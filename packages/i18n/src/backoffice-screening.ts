/**
 * BO-44 « Criblage » (#574, lot 9). The French is D3 v172's `BO-44-criblage`, `BO-44-etats` and
 * `BO-44-relancer` (v174's copies for the names).
 */
export const boScreeningFr = {
  'bo.screening.title': 'Criblage',
  'bo.screening.link': 'Voir les criblages',
  'bo.screening.back': 'Conformité',
  'bo.screening.relaunch': 'Relancer un criblage',
  'bo.screening.schedule.title': 'Criblage programmé',
  'bo.screening.schedule.rule': 'Règle',
  'bo.screening.schedule.rule.manual':
    'Au passage lancé par l’administration, chaque dossier validé qui n’a pas été criblé depuis {{days}} jours',
  'bo.screening.schedule.rule.nightly':
    'Chaque nuit à {{time}}, chaque dossier validé qui n’a pas été criblé depuis {{days}} jours',
  'bo.screening.schedule.next': 'Prochain passage',
  'bo.screening.schedule.last': 'Dernier passage',
  'bo.screening.schedule.running': 'En cours : {{n}} dossiers criblés sur {{due}}.',
  'bo.screening.schedule.running.one': 'En cours : 1 dossier criblé sur {{due}}.',
  'bo.screening.schedule.started': 'Commencé le {{date}} à {{time}}',
  'bo.screening.schedule.last.none': 'Aucun',
  'bo.screening.schedule.at': '{{date}} à {{time}}',
  'bo.screening.schedule.done.one': '1 dossier criblé, {{hits}}.',
  'bo.screening.schedule.done': '{{n}} dossiers criblés, {{hits}}.',
  'bo.screening.schedule.hits.none': 'aucune correspondance',
  'bo.screening.schedule.hits.one': '1 correspondance possible',
  'bo.screening.schedule.hits': '{{n}} correspondances possibles',
  'bo.screening.schedule.see': 'Voir ces criblages',
  'bo.screening.schedule.nothing':
    'Aucun dossier à cribler : tous l’ont été depuis moins de {{days}} jours.',
  'bo.screening.schedule.interrupted.one':
    'Interrompu : {{provider}} ne répondait pas. 1 dossier reste à cribler ; il passera au prochain passage.',
  'bo.screening.schedule.interrupted':
    'Interrompu : {{provider}} ne répondait pas. {{n}} dossiers restent à cribler ; ils passeront au prochain passage.',
  'bo.screening.schedule.interrupted.one.quota':
    'Interrompu : plafond de requêtes de la démonstration atteint. 1 dossier reste à cribler ; il passera au prochain passage.',
  'bo.screening.schedule.interrupted.quota':
    'Interrompu : plafond de requêtes de la démonstration atteint. {{n}} dossiers restent à cribler ; ils passeront au prochain passage.',
  'bo.screening.schedule.interrupted.one.night':
    'Interrompu : {{provider}} ne répondait pas. 1 dossier reste à cribler ; il passera la nuit prochaine.',
  'bo.screening.schedule.interrupted.night':
    'Interrompu : {{provider}} ne répondait pas. {{n}} dossiers restent à cribler ; ils passeront la nuit prochaine.',
  'bo.screening.schedule.interrupted.one.quota.night':
    'Interrompu : plafond de requêtes de la démonstration atteint. 1 dossier reste à cribler ; il passera la nuit prochaine.',
  'bo.screening.schedule.interrupted.quota.night':
    'Interrompu : plafond de requêtes de la démonstration atteint. {{n}} dossiers restent à cribler ; ils passeront la nuit prochaine.',
  'bo.screening.schedule.foot':
    'Les nouveaux dossiers et les nouvelles souscriptions sont criblés à part, dès leur arrivée.',
  'bo.screening.schedule.edit': 'Modifier dans les paramètres',
  'bo.screening.schedule.byAdmin': 'Réglé par l’administration, dans les paramètres.',
  'bo.screening.provider.title': 'Fournisseur',
  'bo.screening.provider.state.connected': 'Connecté',
  'bo.screening.provider.state.failed': 'En échec',
  'bo.screening.provider.state.simulated': 'Simulé',
  'bo.screening.provider.row': 'Fournisseur',
  'bo.screening.provider.opensanctions': 'OpenSanctions',
  'bo.screening.provider.opensanctions.sub':
    'Listes de sanctions et de personnes politiquement exposées. Source de démonstration',
  'bo.screening.provider.simulated': 'Fournisseur simulé',
  'bo.screening.provider.simulated.subject': 'Le fournisseur simulé',
  'bo.screening.provider.simulated.sub':
    'Remplace OpenSanctions dans cet environnement. Ses correspondances sont des entrées fictives',
  'bo.screening.provider.exchange': 'Dernier échange',
  'bo.screening.provider.exchange.none': 'Aucun',
  'bo.screening.provider.exchange.lists': 'Listes du {{date}}',
  'bo.screening.provider.at': '{{date}}, {{time}}',
  'bo.screening.provider.exchange.simulated':
    'Réponses fixées par la démonstration, sans appel extérieur',
  'bo.screening.provider.error': 'Dernière erreur',
  'bo.screening.provider.error.timeout': '{{at}} : pas de réponse en {{seconds}} secondes',
  'bo.screening.provider.error.quota':
    '{{at}} : plafond de requêtes atteint, aucune requête n’est partie',
  'bo.screening.provider.error.unavailable': '{{at}} : le fournisseur a répondu par une erreur',
  'bo.screening.provider.error.sub':
    'Dernier échange réussi : {{at}}. Aucun criblage ne part tant qu’il ne répond pas ; le prochain passage reprend les dossiers qui n’ont pas été criblés.',
  'bo.screening.provider.error.sub.never':
    'Aucun échange réussi. Aucun criblage ne part tant qu’il ne répond pas ; le prochain passage reprend les dossiers qui n’ont pas été criblés.',
  'bo.screening.filter.subject': 'Sujet',
  'bo.screening.filter.subject.hint': 'Nom ou référence',
  'bo.screening.filter.trigger': 'Déclencheur',
  'bo.screening.filter.trigger.all': 'Tous les déclencheurs',
  'bo.screening.filter.result': 'Résultat',
  'bo.screening.filter.result.all': 'Tous les résultats',
  'bo.screening.filter.result.hits': 'Avec correspondance',
  'bo.screening.filter.result.none': 'Sans correspondance',
  'bo.screening.filter.period': 'Période',
  'bo.screening.trigger.file_submitted': 'Dépôt du dossier',
  'bo.screening.trigger.subscription': 'Nouvelle souscription',
  'bo.screening.trigger.scheduled': 'Criblage programmé',
  'bo.screening.trigger.manual': 'Relancé',
  'bo.screening.trigger.file_submitted.sub': 'Confirmé par le client le {{date}}',
  'bo.screening.trigger.subscription.sub': '{{reference}}, signée',
  'bo.screening.trigger.subscription.ref': '{{reference}}',
  'bo.screening.trigger.scheduled.sub': 'Non criblé depuis {{days}} jours',
  'bo.screening.trigger.scheduled.sub.f': 'Non criblée depuis {{days}} jours',
  'bo.screening.trigger.manual.sub': 'Par {{name}}',
  'bo.screening.trigger.manual.me': 'Par {{name}} (vous)',
  'bo.screening.runs.title': 'Exécutions',
  'bo.screening.runs.caption':
    '{{count}} {{when}}, du plus récent au plus ancien. Une ligne par sujet criblé ; une entité compte ses personnes avec elle.',
  'bo.screening.runs.count.one': '1 criblage',
  'bo.screening.runs.count': '{{n}} criblages',
  'bo.screening.runs.when.pass': 'du passage du {{date}} à {{time}}',
  'bo.screening.runs.pages': 'Pages des criblages',
  'bo.screening.col.date': 'Date',
  'bo.screening.col.subject': 'Sujet',
  'bo.screening.col.trigger': 'Déclencheur',
  'bo.screening.col.provider': 'Fournisseur',
  'bo.screening.col.hits': 'Correspondances',
  'bo.screening.kind.person': 'Personne',
  'bo.screening.kind.organisation': 'Entité',
  'bo.screening.subject.sub': '{{kind}}, {{file}}',
  'bo.screening.file.draft': 'dossier en cours',
  'bo.screening.file.submitted': 'dossier déposé',
  'bo.screening.file.in_review': 'dossier en revue',
  'bo.screening.file.info_requested': 'élément demandé',
  'bo.screening.file.approved': 'dossier validé',
  'bo.screening.file.update_due': 'mise à jour attendue',
  'bo.screening.file.restricted': 'opérations restreintes',
  'bo.screening.file.rejected': 'dossier refusé',
  'bo.screening.file.overdue': 'revue en retard',
  'bo.screening.hits.none': 'Aucune',
  'bo.screening.hits.one': '1 correspondance possible',
  'bo.screening.hits': '{{n}} correspondances possibles',
  'bo.screening.hit.pending': 'À traiter',
  'bo.screening.hit.cleared': 'Écartée le {{date}}, {{reason}}',
  'bo.screening.hit.cleared.bare': 'Écartée le {{date}}',
  'bo.screening.hit.confirmed': 'Confirmée le {{date}}',
  'bo.screening.note':
    'Une correspondance est possible, jamais une décision : un dossier criblé qui en a une ouvre une tâche « Revoir une correspondance », une seule pour toutes ses correspondances, dans',
  'bo.screening.note.link': 'Conformité',
  'bo.screening.note.end': '. Réservé à la conformité.',
  'bo.screening.empty.title': 'Aucun criblage pour l’instant',
  'bo.screening.empty.text':
    'Le premier part au dépôt d’un dossier ou d’une souscription, ou avec « Relancer un criblage ».',
  'bo.screening.empty.filtered': 'Aucun criblage ne répond à ces filtres',
  'bo.screening.empty.filtered.text': 'Changez la période ou retirez un filtre.',
  'bo.screening.empty.clear': 'Retirer les filtres',
  'bo.screening.panel.sub.manual': 'Pour un titulaire, en dehors du passage programmé',
  'bo.screening.panel.holder': 'Titulaire',
  'bo.screening.panel.holder.help': 'Personnes et entités qui ont un dossier, même clos.',
  'bo.screening.panel.holder.placeholder': 'Nom d’une personne ou d’une entité',
  'bo.screening.panel.group.people': 'Personnes',
  'bo.screening.panel.group.entities': 'Entités',
  'bo.screening.panel.empty': 'Aucun titulaire pour « {{text}} ».',
  'bo.screening.panel.empty.help':
    'Cherchez par le nom d’une personne ou d’une entité. Une personne sans dossier ne se crible pas ici.',
  'bo.screening.panel.meta.entity.none': 'Entité',
  'bo.screening.panel.meta.entity.one': 'Entité et 1 personne',
  'bo.screening.panel.meta.entity': 'Entité et {{n}} personnes',
  'bo.screening.panel.meta.last': 'dernier criblage le {{date}}',
  'bo.screening.panel.change': 'Changer',
  'bo.screening.panel.file': 'Dossier',
  'bo.screening.panel.file.approved': 'Validé le {{date}}, au niveau {{level}}',
  'bo.screening.panel.file.overdue': 'Revue en retard depuis le {{date}}',
  'bo.screening.panel.channel': 'Canal',
  'bo.screening.channel.direct': 'Direct',
  'bo.screening.channel.advised': 'Conseillé',
  'bo.screening.channel.advised.firm': 'Conseillé, {{firm}}',
  'bo.screening.channel.institutional': 'Institutionnel',
  'bo.screening.panel.last': 'Dernier criblage',
  'bo.screening.panel.last.text': '{{date}}, {{trigger}} : {{hits}}',
  'bo.screening.panel.scope': 'Périmètre',
  'bo.screening.panel.scope.person': 'La personne',
  'bo.screening.panel.scope.entity': 'L’entité seule',
  'bo.screening.panel.scope.entity.one': 'L’entité et sa personne : {{people}}',
  'bo.screening.panel.scope.entity.many': 'L’entité et ses {{n}} personnes : {{people}}',
  'bo.screening.panel.people.sep': ' ; ',
  'bo.screening.role.legal_representative': 'représentant légal',
  'bo.screening.role.authorised_signatory': 'signataire',
  'bo.screening.role.beneficial_owner': 'bénéficiaire effectif',
  'bo.screening.panel.note':
    'Contre le fournisseur simulé, qui remplace OpenSanctions dans cet environnement. Le criblage s’inscrit dans l’historique du dossier, avec votre nom. Un dossier qui a une correspondance possible ouvre une tâche « Revoir une correspondance », une seule pour toutes ses correspondances.',
  'bo.screening.panel.note.live':
    'Contre les listes d’OpenSanctions, source de démonstration. Le criblage s’inscrit dans l’historique du dossier, avec votre nom. Un dossier qui a une correspondance possible ouvre une tâche « Revoir une correspondance », une seule pour toutes ses correspondances.',
  'bo.screening.panel.submit': 'Lancer le criblage',
  'bo.screening.panel.busy': 'Criblage en cours',
  'bo.screening.panel.busy.note':
    'Criblage de {{name}}, depuis {{time}}. Vous pouvez fermer le volet : le résultat s’inscrit dans les exécutions.',
  'bo.screening.panel.retry': 'Réessayer',
  'bo.screening.panel.again': 'Relancer un autre criblage',
  'bo.screening.result.none': 'Aucune correspondance',
  'bo.screening.result.hits.one': '1 correspondance possible',
  'bo.screening.result.hits': '{{n}} correspondances possibles',
  'bo.screening.result.who.m': '{{name}}, criblé le {{date}} à {{time}}.',
  'bo.screening.result.who.f': '{{name}}, criblée le {{date}} à {{time}}.',
  'bo.screening.result.who.entity': '{{name}}, criblée le {{date}} à {{time}}.',
  'bo.screening.result.who.entity.one': '{{name}} et sa personne, criblées le {{date}} à {{time}}.',
  'bo.screening.result.who.entity.many':
    '{{name}} et ses {{n}} personnes, criblées le {{date}} à {{time}}.',
  'bo.screening.result.who.m.lists':
    '{{name}}, criblé le {{date}} à {{time}} contre les listes du {{lists}}.',
  'bo.screening.result.who.f.lists':
    '{{name}}, criblée le {{date}} à {{time}} contre les listes du {{lists}}.',
  'bo.screening.result.who.entity.lists':
    '{{name}}, criblée le {{date}} à {{time}} contre les listes du {{lists}}.',
  'bo.screening.result.who.entity.one.lists':
    '{{name}} et sa personne, criblées le {{date}} à {{time}} contre les listes du {{lists}}.',
  'bo.screening.result.who.entity.many.lists':
    '{{name}} et ses {{n}} personnes, criblées le {{date}} à {{time}} contre les listes du {{lists}}.',
  'bo.screening.result.none.text': 'La ligne s’ajoute en tête des exécutions.',
  'bo.screening.result.none.text.many': 'Les lignes s’ajoutent en tête des exécutions.',
  'bo.screening.result.tasks.one':
    'Une tâche « Revoir une correspondance » est ouverte pour le dossier, non assignée.',
  'bo.screening.result.tasks.many':
    'Une tâche « Revoir une correspondance » est ouverte pour le dossier, non assignée : elle porte les {{n}} correspondances.',
  'bo.screening.result.list': 'Correspondances possibles',
  'bo.screening.result.hit': '{{roles}} · similarité du nom {{pct}} %',
  'bo.screening.result.hit.entity': 'L’entité · similarité du nom {{pct}} %',
  'bo.screening.result.hit.person': 'La personne · similarité du nom {{pct}} %',
  'bo.screening.result.clear': 'Aucune pour {{names}}.',
  'bo.screening.result.known.title': 'Correspondance déjà relevée',
  'bo.screening.result.known.for': 'Aucune nouvelle correspondance pour {{who}}',
  'bo.screening.result.known.one': 'La correspondance relevée le {{date}} reste à traiter.',
  'bo.screening.result.known': 'Les {{n}} correspondances relevées avant restent à traiter.',
  'bo.screening.result.known.list': 'Correspondance à traiter',
  'bo.screening.result.known.list.many': 'Correspondances à traiter',
  'bo.screening.result.hit.raised': 'Relevée le {{date}} · similarité du nom {{pct}} %',
  'bo.screening.result.and': ' et ',
  'bo.screening.result.fictitious': 'Entrées fictives de la démonstration.',
  'bo.screening.result.example':
    '« {{name}} » est une correspondance inventée pour la démonstration ; les autres viennent des listes d’OpenSanctions.',
  'bo.screening.failed.title': '{{provider}} ne répond pas',
  'bo.screening.failed.title.quota': 'Plafond de criblage atteint',
  'bo.screening.failed.text.quota':
    'La démonstration plafonne les requêtes envoyées à OpenSanctions (par jour, par compte et au total). Aucun criblage n’a été fait pour {{name}}, rien n’a changé à son dossier. Réessayez demain.',
  'bo.screening.failed.text':
    'Aucun criblage n’a été fait pour {{name}}, rien n’a changé à son dossier. Réessayez dans quelques minutes.',
  'bo.screening.unavailable': 'Le criblage ne se lit pas pour l’instant.',
  // D3 v187 `BO-44-direct-etats` (#805): a ceiling reached is a limit of the demonstration.
  'bo.screening.provider.state.limited': 'Limite du jour atteinte',
  'bo.screening.provider.live': 'Criblages en direct',
  'bo.screening.provider.live.resume': 'Reprennent demain',
  'bo.screening.provider.live.reached':
    'Plafond quotidien de la démonstration atteint à {{time}}. Les dossiers non criblés restent « À refaire ».',
  'bo.screening.limit.title': 'Plafond quotidien des criblages en direct atteint',
  'bo.screening.limit.text':
    'Votre compte a fait les criblages en direct permis par jour dans cette démonstration. Ils reprennent demain. Les dossiers non criblés restent « À refaire » ; le passage de la nuit les reprend.',
  'bo.screening.limit.text.day':
    'Les criblages en direct permis par jour dans cette démonstration sont faits. Ils reprennent demain. Les dossiers non criblés restent « À refaire » ; le passage de la nuit les reprend.',
  // BO-41's head and decision (D3 v187 `BO-44-direct-etats` states 3 and 4).
  'bo.file.screening.owed': 'À refaire',
  'bo.file.screening.owed.quota':
    'Le criblage du {{date}} n’a pas abouti : plafond quotidien de la démonstration atteint. Il reprend au passage de la nuit.',
  'bo.file.screening.owed.failed':
    'Le criblage du {{date}} n’a pas abouti : le fournisseur n’a pas répondu. Il reprend au passage de la nuit.',
  'bo.file.screening.owed.added.one':
    'Une personne a été ajoutée au dossier le {{date}}, après le criblage du {{since}} : {{people}}.',
  'bo.file.screening.owed.added.many':
    'Des personnes ont été ajoutées au dossier le {{date}}, après le criblage du {{since}} : {{people}}.',
  // State 3's clean case: who the last screening covered, and how.
  'bo.file.screening.none.entity': 'Aucune correspondance sur l’entité',
  'bo.file.screening.none.entity.one': 'Aucune correspondance sur l’entité et sur 1 personne',
  'bo.file.screening.none.entity.many': 'Aucune correspondance sur l’entité et sur {{n}} personnes',
  'bo.file.screening.ran': 'Criblage du {{date}}',
  'bo.file.screening.ran.live': 'Criblage du {{date}}, en direct',
  'bo.file.screening.see': 'Voir le criblage',
  'bo.file.screening.relaunch': 'Relancer un criblage',
  'bo.file.todo.owed': '1 criblage à refaire',
  'bo.decide.owed.title': 'Refaire d’abord le criblage',
  'bo.decide.owed.text':
    'Le dernier criblage n’a pas abouti. La décision s’ouvre une fois le dossier criblé de nouveau.',
  'bo.decide.owed.text.added.one':
    'Une personne a été ajoutée au dossier après le dernier criblage. La décision s’ouvre une fois le dossier criblé de nouveau.',
  'bo.decide.owed.text.added.many':
    'Des personnes ont été ajoutées au dossier après le dernier criblage. La décision s’ouvre une fois le dossier criblé de nouveau.',
  'bo.decide.hit.title': 'Traiter d’abord la correspondance possible',
  'bo.decide.hit.text':
    'Le criblage du {{date}} a relevé une correspondance possible sur {{name}}. La décision s’ouvre une fois la correspondance écartée ou confirmée.',
  'bo.decide.hit.link': 'Revoir la correspondance',
  'bo.decide.refused.title': 'La décision n’a pas été enregistrée',
  'bo.decide.refused.hits':
    'Un criblage est arrivé pendant que vous décidiez : il a relevé une correspondance possible sur {{name}}. La décision est fermée jusqu’à ce qu’elle soit traitée ; votre choix est gardé.',
  'bo.decide.refused.owed':
    'Le criblage n’a pas abouti pendant que vous décidiez. La décision est fermée jusqu’à ce que le dossier soit criblé de nouveau ; votre choix est gardé.',
  'bo.decide.refused.added':
    'Une personne a été ajoutée au dossier pendant que vous décidiez. La décision est fermée jusqu’à ce que le dossier soit criblé de nouveau ; votre choix est gardé.',
  // BO-43 « Listes et source » (D3 v188 `BO-43-source-etats`, `BO-43-correspondance-reelle`).
  'bo.hit.run.live': 'Du {{date}}, en direct',
  'bo.hit.lists': 'Listes',
  'bo.hit.sources': 'Listes et source',
  'bo.hit.list.unnamed':
    'Liste pas encore nommée dans la démonstration : son code, tel que le fournisseur le donne',
  'bo.hit.source.see': 'Voir l’entrée chez OpenSanctions',
  'bo.hit.source.newtab': ' (nouvel onglet)',
  'bo.hit.updated.live': 'Dernière modification de l’entrée chez le fournisseur',
  'bo.hit.meta.live':
    'Criblage du {{date}} contre les listes de sanctions et de personnes politiquement exposées : un nom proche de {{name}} figure sur {{lists}}. Entrée lue chez OpenSanctions. Similarité du nom : {{score}} %.',
  'bo.hit.meta.live.nolist':
    'Criblage du {{date}} contre les listes de sanctions et de personnes politiquement exposées : un nom proche de {{name}} y figure. Entrée lue chez OpenSanctions. Similarité du nom : {{score}} %.',
  'bo.hit.meta.lists.one': '1 liste',
  'bo.hit.meta.lists': '{{n}} listes',
  'bo.hit.nature.example':
    'Entrée inventée pour le scénario de démonstration, pas lue chez le fournisseur',
  'bo.hit.provider.example': 'La démonstration, sans appel au fournisseur',
  'bo.hit.notGiven': 'Non donné',
  // BO-91's labels of the lines BO-44 writes.
  'bo.audit.action.file.screening_failed':
    'Criblage non fait (fournisseur sans réponse ou plafond atteint)',
  'bo.audit.action.screening.pass': 'Criblage programmé',
  'bo.audit.action.screening.pass_started': 'Criblage programmé commencé',
}

export const boScreeningEn: Record<keyof typeof boScreeningFr, string> = {
  'bo.screening.title': 'Screening',
  'bo.screening.link': 'See the screenings',
  'bo.screening.back': 'Compliance',
  'bo.screening.relaunch': 'Screen again',
  'bo.screening.schedule.title': 'Scheduled screening',
  'bo.screening.schedule.rule': 'Rule',
  'bo.screening.schedule.rule.manual':
    'At the run the administration starts, every approved file not screened for {{days}} days',
  'bo.screening.schedule.rule.nightly':
    'Each night at {{time}}, every approved file not screened for {{days}} days',
  'bo.screening.schedule.next': 'Next run',
  'bo.screening.schedule.last': 'Last run',
  'bo.screening.schedule.running': 'Running: {{n}} of {{due}} files screened.',
  'bo.screening.schedule.running.one': 'Running: 1 of {{due}} files screened.',
  'bo.screening.schedule.started': 'Started on {{date}} at {{time}}',
  'bo.screening.schedule.last.none': 'None',
  'bo.screening.schedule.at': '{{date}} at {{time}}',
  'bo.screening.schedule.done.one': '1 file screened, {{hits}}.',
  'bo.screening.schedule.done': '{{n}} files screened, {{hits}}.',
  'bo.screening.schedule.hits.none': 'no match',
  'bo.screening.schedule.hits.one': '1 possible match',
  'bo.screening.schedule.hits': '{{n}} possible matches',
  'bo.screening.schedule.see': 'See these screenings',
  'bo.screening.schedule.nothing':
    'No file to screen: all were screened less than {{days}} days ago.',
  'bo.screening.schedule.interrupted.one':
    'Interrupted: {{provider}} did not answer. 1 file is left to screen; it goes in the next run.',
  'bo.screening.schedule.interrupted':
    'Interrupted: {{provider}} did not answer. {{n}} files are left to screen; they go in the next run.',
  'bo.screening.schedule.interrupted.one.quota':
    'Interrupted: the demonstration’s query ceiling was reached. 1 file is left to screen; it goes in the next run.',
  'bo.screening.schedule.interrupted.quota':
    'Interrupted: the demonstration’s query ceiling was reached. {{n}} files are left to screen; they go in the next run.',
  'bo.screening.schedule.interrupted.one.night':
    'Interrupted: {{provider}} did not answer. 1 file is left to screen; it goes in next night’s run.',
  'bo.screening.schedule.interrupted.night':
    'Interrupted: {{provider}} did not answer. {{n}} files are left to screen; they go in next night’s run.',
  'bo.screening.schedule.interrupted.one.quota.night':
    'Interrupted: the demonstration’s query ceiling was reached. 1 file is left to screen; it goes in next night’s run.',
  'bo.screening.schedule.interrupted.quota.night':
    'Interrupted: the demonstration’s query ceiling was reached. {{n}} files are left to screen; they go in next night’s run.',
  'bo.screening.schedule.foot':
    'New files and new subscriptions are screened on their own, as soon as they arrive.',
  'bo.screening.schedule.edit': 'Edit in the settings',
  'bo.screening.schedule.byAdmin': 'Set by the administration, in the settings.',
  'bo.screening.provider.title': 'Provider',
  'bo.screening.provider.state.connected': 'Connected',
  'bo.screening.provider.state.failed': 'Failing',
  'bo.screening.provider.state.simulated': 'Simulated',
  'bo.screening.provider.row': 'Provider',
  'bo.screening.provider.opensanctions': 'OpenSanctions',
  'bo.screening.provider.opensanctions.sub':
    'Sanctions and politically exposed persons lists. Demonstration source',
  'bo.screening.provider.simulated': 'Simulated provider',
  'bo.screening.provider.simulated.subject': 'The simulated provider',
  'bo.screening.provider.simulated.sub':
    'Stands in for OpenSanctions in this environment. Its matches are fictitious entries',
  'bo.screening.provider.exchange': 'Last exchange',
  'bo.screening.provider.exchange.none': 'None',
  'bo.screening.provider.exchange.lists': 'Lists of {{date}}',
  'bo.screening.provider.at': '{{date}}, {{time}}',
  'bo.screening.provider.exchange.simulated':
    'Answers set by the demonstration, with no outside call',
  'bo.screening.provider.error': 'Last error',
  'bo.screening.provider.error.timeout': '{{at}}: no answer within {{seconds}} seconds',
  'bo.screening.provider.error.quota': '{{at}}: query ceiling reached, no query was sent',
  'bo.screening.provider.error.unavailable': '{{at}}: the provider answered with an error',
  'bo.screening.provider.error.sub':
    'Last successful exchange: {{at}}. No screening leaves while it does not answer; the next run takes up the files not screened.',
  'bo.screening.provider.error.sub.never':
    'No successful exchange. No screening leaves while it does not answer; the next run takes up the files not screened.',
  'bo.screening.filter.subject': 'Subject',
  'bo.screening.filter.subject.hint': 'Name or reference',
  'bo.screening.filter.trigger': 'Trigger',
  'bo.screening.filter.trigger.all': 'All triggers',
  'bo.screening.filter.result': 'Result',
  'bo.screening.filter.result.all': 'All results',
  'bo.screening.filter.result.hits': 'With a match',
  'bo.screening.filter.result.none': 'No match',
  'bo.screening.filter.period': 'Period',
  'bo.screening.trigger.file_submitted': 'File submitted',
  'bo.screening.trigger.subscription': 'New subscription',
  'bo.screening.trigger.scheduled': 'Scheduled screening',
  'bo.screening.trigger.manual': 'Screened again',
  'bo.screening.trigger.file_submitted.sub': 'Confirmed by the client on {{date}}',
  'bo.screening.trigger.subscription.sub': '{{reference}}, signed',
  'bo.screening.trigger.subscription.ref': '{{reference}}',
  'bo.screening.trigger.scheduled.sub': 'Not screened for {{days}} days',
  'bo.screening.trigger.scheduled.sub.f': 'Not screened for {{days}} days',
  'bo.screening.trigger.manual.sub': 'By {{name}}',
  'bo.screening.trigger.manual.me': 'By {{name}} (you)',
  'bo.screening.runs.title': 'Runs',
  'bo.screening.runs.caption':
    '{{count}} {{when}}, newest first. One line per subject screened; an entity counts its people with it.',
  'bo.screening.runs.count.one': '1 screening',
  'bo.screening.runs.count': '{{n}} screenings',
  'bo.screening.runs.when.pass': 'of the run of {{date}} at {{time}}',
  'bo.screening.runs.pages': 'Pages of the screenings',
  'bo.screening.col.date': 'Date',
  'bo.screening.col.subject': 'Subject',
  'bo.screening.col.trigger': 'Trigger',
  'bo.screening.col.provider': 'Provider',
  'bo.screening.col.hits': 'Matches',
  'bo.screening.kind.person': 'Person',
  'bo.screening.kind.organisation': 'Entity',
  'bo.screening.subject.sub': '{{kind}}, {{file}}',
  'bo.screening.file.draft': 'file being completed',
  'bo.screening.file.submitted': 'file submitted',
  'bo.screening.file.in_review': 'file in review',
  'bo.screening.file.info_requested': 'item requested',
  'bo.screening.file.approved': 'file approved',
  'bo.screening.file.update_due': 'update expected',
  'bo.screening.file.restricted': 'operations restricted',
  'bo.screening.file.rejected': 'file refused',
  'bo.screening.file.overdue': 'review overdue',
  'bo.screening.hits.none': 'None',
  'bo.screening.hits.one': '1 possible match',
  'bo.screening.hits': '{{n}} possible matches',
  'bo.screening.hit.pending': 'To review',
  'bo.screening.hit.cleared': 'Cleared on {{date}}, {{reason}}',
  'bo.screening.hit.cleared.bare': 'Cleared on {{date}}',
  'bo.screening.hit.confirmed': 'Confirmed on {{date}}',
  'bo.screening.note':
    'A match is possible, never a decision: a screened file with one opens a task “Review a match”, one for all its matches, in',
  'bo.screening.note.link': 'Compliance',
  'bo.screening.note.end': '. Compliance only.',
  'bo.screening.empty.title': 'No screening yet',
  'bo.screening.empty.text':
    'The first leaves when a file or a subscription is submitted, or with “Screen again”.',
  'bo.screening.empty.filtered': 'No screening matches these filters',
  'bo.screening.empty.filtered.text': 'Change the period or remove a filter.',
  'bo.screening.empty.clear': 'Remove the filters',
  'bo.screening.panel.sub.manual': 'For one holder, outside the scheduled run',
  'bo.screening.panel.holder': 'Holder',
  'bo.screening.panel.holder.help': 'People and entities that have a file, even a closed one.',
  'bo.screening.panel.holder.placeholder': 'Name of a person or an entity',
  'bo.screening.panel.group.people': 'People',
  'bo.screening.panel.group.entities': 'Entities',
  'bo.screening.panel.empty': 'No holder for “{{text}}”.',
  'bo.screening.panel.empty.help':
    'Search by the name of a person or an entity. A person with no file is not screened here.',
  'bo.screening.panel.meta.entity.none': 'Entity',
  'bo.screening.panel.meta.entity.one': 'Entity and 1 person',
  'bo.screening.panel.meta.entity': 'Entity and {{n}} people',
  'bo.screening.panel.meta.last': 'last screened on {{date}}',
  'bo.screening.panel.change': 'Change',
  'bo.screening.panel.file': 'File',
  'bo.screening.panel.file.approved': 'Approved on {{date}}, at the {{level}} level',
  'bo.screening.panel.file.overdue': 'Review overdue since {{date}}',
  'bo.screening.panel.channel': 'Channel',
  'bo.screening.channel.direct': 'Direct',
  'bo.screening.channel.advised': 'Advised',
  'bo.screening.channel.advised.firm': 'Advised, {{firm}}',
  'bo.screening.channel.institutional': 'Institutional',
  'bo.screening.panel.last': 'Last screening',
  'bo.screening.panel.last.text': '{{date}}, {{trigger}}: {{hits}}',
  'bo.screening.panel.scope': 'Scope',
  'bo.screening.panel.scope.person': 'The person',
  'bo.screening.panel.scope.entity': 'The entity alone',
  'bo.screening.panel.scope.entity.one': 'The entity and its person: {{people}}',
  'bo.screening.panel.scope.entity.many': 'The entity and its {{n}} people: {{people}}',
  'bo.screening.panel.people.sep': '; ',
  'bo.screening.role.legal_representative': 'legal representative',
  'bo.screening.role.authorised_signatory': 'signatory',
  'bo.screening.role.beneficial_owner': 'beneficial owner',
  'bo.screening.panel.note':
    'Against the simulated provider, which stands in for OpenSanctions in this environment. The screening goes in the file’s history, with your name. A file with a possible match opens a task “Review a match”, one for all its matches.',
  'bo.screening.panel.note.live':
    'Against OpenSanctions’ lists, a demonstration source. The screening goes in the file’s history, with your name. A file with a possible match opens a task “Review a match”, one for all its matches.',
  'bo.screening.panel.submit': 'Start the screening',
  'bo.screening.panel.busy': 'Screening',
  'bo.screening.panel.busy.note':
    'Screening {{name}}, since {{time}}. You can close the panel: the result is added to the runs.',
  'bo.screening.panel.retry': 'Try again',
  'bo.screening.panel.again': 'Screen another holder',
  'bo.screening.result.none': 'No match',
  'bo.screening.result.hits.one': '1 possible match',
  'bo.screening.result.hits': '{{n}} possible matches',
  'bo.screening.result.who.m': '{{name}}, screened on {{date}} at {{time}}.',
  'bo.screening.result.who.f': '{{name}}, screened on {{date}} at {{time}}.',
  'bo.screening.result.who.entity': '{{name}}, screened on {{date}} at {{time}}.',
  'bo.screening.result.who.entity.one':
    '{{name}} and its person, screened on {{date}} at {{time}}.',
  'bo.screening.result.who.entity.many':
    '{{name}} and its {{n}} people, screened on {{date}} at {{time}}.',
  'bo.screening.result.who.m.lists':
    '{{name}}, screened on {{date}} at {{time}} against the lists of {{lists}}.',
  'bo.screening.result.who.f.lists':
    '{{name}}, screened on {{date}} at {{time}} against the lists of {{lists}}.',
  'bo.screening.result.who.entity.lists':
    '{{name}}, screened on {{date}} at {{time}} against the lists of {{lists}}.',
  'bo.screening.result.who.entity.one.lists':
    '{{name}} and its person, screened on {{date}} at {{time}} against the lists of {{lists}}.',
  'bo.screening.result.who.entity.many.lists':
    '{{name}} and its {{n}} people, screened on {{date}} at {{time}} against the lists of {{lists}}.',
  'bo.screening.result.none.text': 'The line is added at the top of the runs.',
  'bo.screening.result.none.text.many': 'The lines are added at the top of the runs.',
  'bo.screening.result.tasks.one': 'A task “Review a match” is open for the file, unassigned.',
  'bo.screening.result.tasks.many':
    'A task “Review a match” is open for the file, unassigned: it holds the {{n}} matches.',
  'bo.screening.result.list': 'Possible matches',
  'bo.screening.result.hit': '{{roles}} · name similarity {{pct}}%',
  'bo.screening.result.hit.entity': 'The entity · name similarity {{pct}}%',
  'bo.screening.result.hit.person': 'The person · name similarity {{pct}}%',
  'bo.screening.result.clear': 'None for {{names}}.',
  'bo.screening.result.known.title': 'Match already raised',
  'bo.screening.result.known.for': 'No new match for {{who}}',
  'bo.screening.result.known.one': 'The match raised on {{date}} is still to review.',
  'bo.screening.result.known': 'The {{n}} matches raised before are still to review.',
  'bo.screening.result.known.list': 'Match to review',
  'bo.screening.result.known.list.many': 'Matches to review',
  'bo.screening.result.hit.raised': 'Raised on {{date}} · name similarity {{pct}} %',
  'bo.screening.result.and': ' and ',
  'bo.screening.result.fictitious': 'Fictitious entries of the demonstration.',
  'bo.screening.result.example':
    '« {{name}} » is a match invented for the demonstration; the others come from OpenSanctions’ lists.',
  'bo.screening.failed.title': '{{provider}} does not answer',
  'bo.screening.failed.title.quota': 'Screening ceiling reached',
  'bo.screening.failed.text.quota':
    'The demonstration caps the queries sent to OpenSanctions (per day, per account and in all). No screening was made for {{name}}; nothing changed on the file. Try again tomorrow.',
  'bo.screening.failed.text':
    'No screening was made for {{name}}; nothing changed on the file. Try again in a few minutes.',
  'bo.screening.unavailable': 'The screening cannot be read right now.',
  'bo.screening.provider.state.limited': 'Day’s limit reached',
  'bo.screening.provider.live': 'Live screenings',
  'bo.screening.provider.live.resume': 'Resume tomorrow',
  'bo.screening.provider.live.reached':
    'The demonstration’s daily ceiling was reached at {{time}}. Files not screened stay « To redo ».',
  'bo.screening.limit.title': 'Daily ceiling of live screenings reached',
  'bo.screening.limit.text':
    'Your account made the live screenings allowed per day in this demonstration. They resume tomorrow. Files not screened stay « To redo »; the night’s pass takes them up.',
  'bo.screening.limit.text.day':
    'The live screenings allowed per day in this demonstration are made. They resume tomorrow. Files not screened stay « To redo »; the night’s pass takes them up.',
  'bo.file.screening.owed': 'To redo',
  'bo.file.screening.owed.quota':
    'The screening of {{date}} did not go through: the demonstration’s daily ceiling was reached. It resumes at the night’s pass.',
  'bo.file.screening.owed.failed':
    'The screening of {{date}} did not go through: the provider did not answer. It resumes at the night’s pass.',
  'bo.file.screening.owed.added.one':
    'A person was added to the file on {{date}}, after the screening of {{since}}: {{people}}.',
  'bo.file.screening.owed.added.many':
    'People were added to the file on {{date}}, after the screening of {{since}}: {{people}}.',
  'bo.file.screening.none.entity': 'No match on the entity',
  'bo.file.screening.none.entity.one': 'No match on the entity and on 1 person',
  'bo.file.screening.none.entity.many': 'No match on the entity and on {{n}} people',
  'bo.file.screening.ran': 'Screening of {{date}}',
  'bo.file.screening.ran.live': 'Screening of {{date}}, live',
  'bo.file.screening.see': 'See the screening',
  'bo.file.screening.relaunch': 'Run a screening again',
  'bo.file.todo.owed': '1 screening to redo',
  'bo.decide.owed.title': 'Redo the screening first',
  'bo.decide.owed.text':
    'The last screening did not go through. The decision opens once the file is screened again.',
  'bo.decide.owed.text.added.one':
    'A person was added to the file after the last screening. The decision opens once the file is screened again.',
  'bo.decide.owed.text.added.many':
    'People were added to the file after the last screening. The decision opens once the file is screened again.',
  'bo.decide.hit.title': 'Review the possible match first',
  'bo.decide.hit.text':
    'The screening of {{date}} found a possible match on {{name}}. The decision opens once the match is cleared or confirmed.',
  'bo.decide.hit.link': 'Review the match',
  'bo.decide.refused.title': 'The decision was not saved',
  'bo.decide.refused.hits':
    'A screening came while you were deciding: it found a possible match on {{name}}. The decision is closed until it is reviewed; your choice is kept.',
  'bo.decide.refused.owed':
    'The screening did not go through while you were deciding. The decision is closed until the file is screened again; your choice is kept.',
  'bo.decide.refused.added':
    'A person was added to the file while you were deciding. The decision is closed until the file is screened again; your choice is kept.',
  'bo.hit.run.live': 'Of {{date}}, live',
  'bo.hit.lists': 'Lists',
  'bo.hit.sources': 'Lists and source',
  'bo.hit.list.unnamed':
    'List not yet named in the demonstration: its code, as the provider gives it',
  'bo.hit.source.see': 'See the entry at OpenSanctions',
  'bo.hit.source.newtab': ' (new tab)',
  'bo.hit.updated.live': 'Last change of the entry at the provider',
  'bo.hit.meta.live':
    'Screening of {{date}} against the sanctions and politically exposed persons lists: a name close to {{name}} is on {{lists}}. Entry read at OpenSanctions. Name similarity: {{score}} %.',
  'bo.hit.meta.live.nolist':
    'Screening of {{date}} against the sanctions and politically exposed persons lists: a name close to {{name}} is on them. Entry read at OpenSanctions. Name similarity: {{score}} %.',
  'bo.hit.meta.lists.one': '1 list',
  'bo.hit.meta.lists': '{{n}} lists',
  'bo.hit.nature.example':
    'Entry invented for the demonstration’s scenario, not read at the provider',
  'bo.hit.provider.example': 'The demonstration, with no call to the provider',
  'bo.hit.notGiven': 'Not given',
  'bo.audit.action.file.screening_failed':
    'Screening not made (provider not answering or ceiling reached)',
  'bo.audit.action.screening.pass': 'Scheduled screening',
  'bo.audit.action.screening.pass_started': 'Scheduled screening started',
}
