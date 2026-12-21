// « Aider le client » on an identity piece (#574, D2 v184 `PAR-26-aide` states 18 a to 18 f, with
// D2 v176 `PAR-24-verso` for the back): texts as the frames write them; a value in braces is filled
// by the screen. The few states the frames leave unwritten (the front showing the back, a back of
// another card, a name that differs, a field left empty on « Envoyer ») follow their pattern.
export const partnerAidIdentityFr = {
  'partner.aid.id.note':
    'Ce que vous déposez sera marqué « Saisi par le conseiller » ; le client le confirmera.',
  'partner.aid.id.note.f':
    'Ce que vous déposez sera marqué « Saisi par le conseiller » ; la cliente le confirmera.',
  'partner.aid.id.piece': 'Nouvelle pièce d’identité',
  'partner.aid.id.front': 'Recto',
  'partner.aid.id.back': 'Verso',
  'partner.aid.id.single': 'Pièce',
  'partner.aid.id.drop': 'Déposez la nouvelle pièce d’identité',
  'partner.aid.id.drop.hint':
    'PDF, JPEG, PNG ou HEIC, 20 Mo au plus. Une carte d’identité : le recto d’abord, puis le verso',
  'partner.aid.id.drop.back.identity_card': 'Déposez le verso de la carte d’identité',
  'partner.aid.id.drop.back.residence_permit': 'Déposez le verso du titre de séjour',
  'partner.aid.id.drop.back.hint':
    'La face avec la bande de lecture en bas (les lignes de chevrons « <<< »). PDF, JPEG, PNG ou HEIC, 20 Mo au plus',
  'partner.aid.id.photo': 'Prendre en photo',
  'partner.aid.id.photo.front': 'Photographiez la nouvelle pièce d’identité',
  'partner.aid.id.photo.back.identity_card': 'Photographiez le verso de la carte',
  'partner.aid.id.photo.back.residence_permit': 'Photographiez le verso du titre de séjour',
  'partner.aid.id.photo.back.hint': 'La face avec la bande de lecture en bas',
  'partner.aid.id.again.back.note.phone':
    'C’est encore le recto. Retournez la carte et photographiez l’autre face.',
  'partner.aid.id.reading.front': 'Lecture de la pièce…',
  'partner.aid.id.reading.back': 'Lecture du verso…',
  'partner.aid.id.read.front': 'Recto · lu automatiquement',
  'partner.aid.id.read.front.identity_card':
    'Recto · carte nationale d’identité, lue automatiquement',
  'partner.aid.id.read.front.residence_permit': 'Recto · titre de séjour, lu automatiquement',
  'partner.aid.id.read.back': 'Verso · lu automatiquement',
  'partner.aid.id.read.both': 'Recto et verso · lus automatiquement',
  'partner.aid.id.read.single': 'Page avec la photo · passeport, lu automatiquement',
  'partner.aid.id.kept.front': 'Recto · gardé, informations non relevées',
  'partner.aid.id.kept.back': 'Verso · gardé, informations non relevées',
  'partner.aid.id.kept.both': 'Recto et verso · gardés, informations non relevées',
  'partner.aid.id.kept.single': 'Page avec la photo · gardée, informations non relevées',
  'partner.aid.id.remove': 'Retirer {{name}}',
  'partner.aid.id.doc.meeting': 'la pièce remise en rendez-vous',
  'partner.aid.id.doc.email': 'la pièce reçue par e-mail',
  'partner.aid.id.doc.post': 'la pièce reçue par courrier',
  'partner.aid.id.doc.client_upload': 'la pièce déposée par le client',
  'partner.aid.id.two_sided.identity_card':
    'Une carte d’identité a deux faces : déposez aussi le verso, plus haut.',
  'partner.aid.id.two_sided.residence_permit':
    'Un titre de séjour a deux faces : déposez aussi le verso, plus haut.',
  'partner.aid.id.unreadable':
    'Ce fichier n’a pas pu être lu. Il est peut-être protégé par un mot de passe, ou endommagé. Il a été supprimé.',
  'partner.aid.id.again.back': 'Ce fichier montre de nouveau le recto',
  'partner.aid.id.again.back.note':
    'C’est encore le recto. Retournez la carte et déposez l’autre face : celle avec la bande de lecture en bas.',
  'partner.aid.id.again.front': 'Ce fichier montre le verso',
  'partner.aid.id.again.front.note':
    'C’est le verso. Déposez d’abord l’autre face : celle avec la photo.',
  'partner.aid.id.mismatch': 'Ce verso ne correspond pas au recto',
  'partner.aid.id.mismatch.note':
    'Ce verso est celui d’une autre pièce. Déposez le verso de la même pièce.',
  'partner.aid.id.closed': 'Cette mise à jour ne peut plus être faite ici. Rechargez la page.',
  'partner.aid.id.fields.read': 'Informations lues, à vérifier',
  'partner.aid.id.fields.typed': 'Informations de la pièce',
  'partner.aid.id.nothing':
    'Les informations n’ont pas pu être relevées sur la pièce. La photo est peut-être floue, coupée ou prise avec un reflet. Saisissez-les en lisant la pièce, ou déposez une meilleure photo.',
  'partner.aid.id.unavailable':
    'La lecture automatique n’est pas disponible pour le moment. Saisissez les informations en lisant la pièce.',
  'partner.aid.id.readings':
    'La lecture automatique a atteint sa limite du jour. Saisissez les informations en lisant la pièce.',
  'partner.aid.id.mark.read': 'Lu sur la pièce d’identité',
  'partner.aid.id.mark.corrected':
    'Corrigé par vous. Lu sur la pièce\u00a0: «\u00a0{{value}}\u00a0»',
  'partner.aid.id.help.missing': 'Non trouvé sur la pièce ; saisissez-le',
  'partner.aid.id.help.back': 'Sera lue sur le verso',
  'partner.aid.id.name.same': 'Nom et prénom lus : {{name}}, comme dans son dossier.',
  'partner.aid.id.name.differs':
    'Nom et prénom lus : {{read}} ; son dossier indique {{file}}. Vérifiez la pièce : la conformité de 1vest le verra.',
  'partner.aid.id.confirm.new': 'Nouvelle pièce',
  'partner.aid.id.confirm.line': '{{type}}, valable jusqu’au {{date}}',
  'partner.aid.id.banner.reading': 'La lecture de la pièce n’est pas terminée.',
  'partner.aid.id.banner.back': 'Il manque le verso de la pièce d’identité.',
  'partner.aid.id.banner.back.link': 'Déposer le verso',
  'partner.aid.id.banner.piece': 'Déposez la nouvelle pièce d’identité avant de l’envoyer.',
  'partner.aid.id.banner.fields': 'Complétez les informations signalées avant d’envoyer.',
  'partner.aid.id.unsaved.piece':
    'Vous avez déposé une nouvelle pièce pour {{name}} sans l’envoyer. Enregistrée, elle vous attend ici ; il ne la voit pas encore.',
  'partner.aid.id.unsaved.piece.f':
    'Vous avez déposé une nouvelle pièce pour {{name}} sans l’envoyer. Enregistrée, elle vous attend ici ; elle ne la voit pas encore.',
  'partner.aid.id.unsaved.fields':
    'Vous avez modifié la nouvelle pièce de {{name}} sans l’envoyer. Enregistrée, elle vous attend ici ; il ne la voit pas encore.',
  'partner.aid.id.unsaved.fields.f':
    'Vous avez modifié la nouvelle pièce de {{name}} sans l’envoyer. Enregistrée, elle vous attend ici ; elle ne la voit pas encore.',
  'partner.aid.id.unsaved.discard': 'Ne pas enregistrer',
  'partner.aid.id.unsaved.cancel': 'Annuler',
  'partner.aid.id.unsaved.failed': 'Le brouillon n’a pas pu être enregistré. Réessayez.',
  'partner.aid.id.draft.mine': 'Brouillon enregistré par vous le {{date}}',
  'partner.aid.id.draft.other': 'Brouillon enregistré par {{name}} le {{date}}',
  'partner.aid.id.draft.anyone': 'Brouillon enregistré le {{date}}',
  'partner.aid.id.others.situation': 'Situation financière',
}

export const partnerAidIdentityEn: Record<keyof typeof partnerAidIdentityFr, string> = {
  'partner.aid.id.note':
    'What you upload will be marked “Entered by the adviser”; the client will confirm it.',
  'partner.aid.id.note.f':
    'What you upload will be marked “Entered by the adviser”; the client will confirm it.',
  'partner.aid.id.piece': 'New identity document',
  'partner.aid.id.front': 'Front',
  'partner.aid.id.back': 'Back',
  'partner.aid.id.single': 'Document',
  'partner.aid.id.drop': 'Drop the new identity document',
  'partner.aid.id.drop.hint':
    'PDF, JPEG, PNG or HEIC, 20 MB at most. An identity card: the front first, then the back',
  'partner.aid.id.drop.back.identity_card': 'Drop the back of the identity card',
  'partner.aid.id.drop.back.residence_permit': 'Drop the back of the residence permit',
  'partner.aid.id.drop.back.hint':
    'The side with the machine-readable zone at the bottom (the lines of chevrons “<<<”). PDF, JPEG, PNG or HEIC, 20 MB at most',
  'partner.aid.id.photo': 'Take a photo',
  'partner.aid.id.photo.front': 'Photograph the new identity document',
  'partner.aid.id.photo.back.identity_card': 'Photograph the back of the card',
  'partner.aid.id.photo.back.residence_permit': 'Photograph the back of the residence permit',
  'partner.aid.id.photo.back.hint': 'The side with the machine-readable zone at the bottom',
  'partner.aid.id.again.back.note.phone':
    'It is the front again. Turn the card over and photograph the other side.',
  'partner.aid.id.reading.front': 'Reading the document…',
  'partner.aid.id.reading.back': 'Reading the back…',
  'partner.aid.id.read.front': 'Front · read automatically',
  'partner.aid.id.read.front.identity_card': 'Front · national identity card, read automatically',
  'partner.aid.id.read.front.residence_permit': 'Front · residence permit, read automatically',
  'partner.aid.id.read.back': 'Back · read automatically',
  'partner.aid.id.read.both': 'Front and back · read automatically',
  'partner.aid.id.read.single': 'Page with the photo · passport, read automatically',
  'partner.aid.id.kept.front': 'Front · kept, no information found',
  'partner.aid.id.kept.back': 'Back · kept, no information found',
  'partner.aid.id.kept.both': 'Front and back · kept, no information found',
  'partner.aid.id.kept.single': 'Page with the photo · kept, no information found',
  'partner.aid.id.remove': 'Remove {{name}}',
  'partner.aid.id.doc.meeting': 'the document handed over in a meeting',
  'partner.aid.id.doc.email': 'the document received by e-mail',
  'partner.aid.id.doc.post': 'the document received by post',
  'partner.aid.id.doc.client_upload': 'the document deposited by the client',
  'partner.aid.id.two_sided.identity_card':
    'An identity card has two sides: drop the back as well, above.',
  'partner.aid.id.two_sided.residence_permit':
    'A residence permit has two sides: drop the back as well, above.',
  'partner.aid.id.unreadable':
    'This file could not be read. It may be password-protected or damaged. It has been deleted.',
  'partner.aid.id.again.back': 'This file shows the front again',
  'partner.aid.id.again.back.note':
    'This is the front again. Turn the card over and drop the other side: the one with the machine-readable zone at the bottom.',
  'partner.aid.id.again.front': 'This file shows the back',
  'partner.aid.id.again.front.note':
    'This is the back. Drop the other side first: the one with the photo.',
  'partner.aid.id.mismatch': 'This back does not match the front',
  'partner.aid.id.mismatch.note':
    'This back belongs to another document. Drop the back of the same document.',
  'partner.aid.id.closed': 'This update can no longer be made here. Reload the page.',
  'partner.aid.id.fields.read': 'Information read, to check',
  'partner.aid.id.fields.typed': 'Document information',
  'partner.aid.id.nothing':
    'The information could not be found on the document. The photo may be blurred, cropped or taken with a glare. Enter it by reading the document, or drop a better photo.',
  'partner.aid.id.unavailable':
    'Automatic reading is not available right now. Enter the information by reading the document.',
  'partner.aid.id.readings':
    'Automatic reading has reached its limit for the day. Enter the information by reading the document.',
  'partner.aid.id.mark.read': 'Read on the identity document',
  'partner.aid.id.mark.corrected': 'Corrected by you. Read on the document: “{{value}}”',
  'partner.aid.id.help.missing': 'Not found on the document; enter it',
  'partner.aid.id.help.back': 'Will be read on the back',
  'partner.aid.id.name.same': 'Name read: {{name}}, as in their file.',
  'partner.aid.id.name.differs':
    'Name read: {{read}}; their file says {{file}}. Check the document: 1vest’s compliance will see it.',
  'partner.aid.id.confirm.new': 'New document',
  'partner.aid.id.confirm.line': '{{type}}, valid until {{date}}',
  'partner.aid.id.banner.reading': 'The document is still being read.',
  'partner.aid.id.banner.back': 'The back of the identity document is missing.',
  'partner.aid.id.banner.back.link': 'Drop the back',
  'partner.aid.id.banner.piece': 'Drop the new identity document before sending it.',
  'partner.aid.id.banner.fields': 'Complete the information marked before sending.',
  'partner.aid.id.unsaved.piece':
    'You have dropped a new document for {{name}} without sending it. Saved, it waits for you here; they do not see it yet.',
  'partner.aid.id.unsaved.piece.f':
    'You have dropped a new document for {{name}} without sending it. Saved, it waits for you here; they do not see it yet.',
  'partner.aid.id.unsaved.fields':
    'You have changed the new document of {{name}} without sending it. Saved, it waits for you here; they do not see it yet.',
  'partner.aid.id.unsaved.fields.f':
    'You have changed the new document of {{name}} without sending it. Saved, it waits for you here; they do not see it yet.',
  'partner.aid.id.unsaved.discard': 'Don’t save',
  'partner.aid.id.unsaved.cancel': 'Cancel',
  'partner.aid.id.unsaved.failed': 'The draft could not be saved. Try again.',
  'partner.aid.id.draft.mine': 'Draft saved by you on {{date}}',
  'partner.aid.id.draft.other': 'Draft saved by {{name}} on {{date}}',
  'partner.aid.id.draft.anyone': 'Draft saved on {{date}}',
  'partner.aid.id.others.situation': 'Financial situation',
}
