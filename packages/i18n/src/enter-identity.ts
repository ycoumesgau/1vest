// « Saisir pour le compte de »: « Identité et pièce d'identité » and « Coordonnées bancaires »
// (D3 v132, v133 `BO-21-saisir-identite`, `-banque`). Labels the investor's steps share are
// read from their keys (`inv.file.identity.*`, `inv.file.bank.*`).

export const enterIdentityFr = {
  'bo.enter.entry.identity': 'Identité et pièce d’identité',
  'bo.enter.entry.bank': 'Coordonnées bancaires',
  'bo.enter.legend.identity': 'Pièce d’identité',
  'bo.enter.legend.bank': 'Compte du dossier',
  'bo.enter.today.identity':
    'Pièce du dossier aujourd’hui : {{type}} n° {{number}}, valable jusqu’au {{date}}.',
  'bo.enter.today.identity.expired':
    'Pièce du dossier aujourd’hui : {{type}} n° {{number}}, expirée le {{date}}.',
  'bo.enter.today.identity.none': 'Aucune pièce d’identité dans le dossier aujourd’hui.',
  'bo.enter.identity.lower.identity_card': 'carte nationale d’identité',
  'bo.enter.identity.lower.passport': 'passeport',
  'bo.enter.identity.lower.residence_permit': 'titre de séjour',
  'bo.enter.today.person.same':
    'Dans le dossier aujourd’hui : inchangé, comme les champs ci-dessous.',
  'bo.enter.today.person.f': 'Dans le dossier aujourd’hui : {{name}}, née le {{date}}.',
  'bo.enter.today.person.m': 'Dans le dossier aujourd’hui : {{name}}, né le {{date}}.',
  'bo.enter.today.person.nodate': 'Dans le dossier aujourd’hui : {{name}}.',
  'bo.enter.today.person.none': 'Aucune identité dans le dossier aujourd’hui.',
  'bo.enter.identity.first.help': 'Dans l’ordre de la pièce.',
  'bo.enter.identity.other.f': 'A-t-elle une autre nationalité ?',
  'bo.enter.identity.other.m': 'A-t-il une autre nationalité ?',
  'bo.enter.identity.third': 'Le dossier garde aussi la nationalité {{nationality}}.',
  'bo.enter.file.filed.two': 'Recto et verso, déposé par vous',
  'bo.enter.file.filed.one': 'Page d’identité, déposée par vous',
  'bo.enter.today.bank': 'Dans le dossier aujourd’hui : {{iban}}, au nom de {{holder}}.',
  'bo.enter.today.bank.none': 'Aucun compte dans le dossier aujourd’hui.',
  'bo.enter.today.bank.unnamed': 'Dans le dossier aujourd’hui : {{iban}}, sans titulaire.',
  'bo.enter.why.piece': 'La pièce reçue est obligatoire : déposez-la d’abord.',
  'bo.enter.civility.Mme': 'Mme',
  'bo.enter.civility.M': 'M.',
  // On a current approved file, core asks her code for an account the back office enters (#353;
  // `CHANGES_ON`): D3 v133's words, `.code`. On any other file she confirms it without a code
  // and no task opens: what core does.
  'bo.enter.bank.hint':
    'Un changement de compte est sensible : {{name}} le confirme dans son espace.',
  'bo.enter.bank.hint.code':
    'Un changement de compte est sensible : {{name}} le confirme avec un code dans son espace, puis la tâche « Valider le compte bancaire » s’ouvre au middle office.',
  'bo.enter.bank.transfer': 'Cet ordre se règle par virement : rien ne change pour lui.',
  'bo.enter.bank.debit.f':
    'Cet ordre se règle par prélèvement : quand {{name}} confirmera le changement, le mandat sur l’ancien compte prendra fin. Elle signera un nouveau mandat une fois le nouveau compte validé.',
  'bo.enter.bank.debit.code.f':
    'Cet ordre se règle par prélèvement : quand {{name}} confirmera le changement par code, le mandat sur l’ancien compte prendra fin. Elle signera un nouveau mandat une fois le nouveau compte validé.',
  'bo.enter.bank.debit.m':
    'Cet ordre se règle par prélèvement : quand {{name}} confirmera le changement, le mandat sur l’ancien compte prendra fin. Il signera un nouveau mandat une fois le nouveau compte validé.',
  'bo.enter.bank.debit.code.m':
    'Cet ordre se règle par prélèvement : quand {{name}} confirmera le changement par code, le mandat sur l’ancien compte prendra fin. Il signera un nouveau mandat une fois le nouveau compte validé.',
  'bo.enter.bank.debit.collected':
    'Le prélèvement de cet ordre est déjà encaissé : rien ne change pour lui.',
  'bo.enter.note.identity.control':
    'L’ordre est déjà envoyé : la souscription garde son statut. {{name}} confirmera sa nouvelle pièce dans son espace ; la ligne 12 du contrôle l’attend.',
  'bo.enter.note.identity':
    'L’ordre est déjà envoyé : la souscription garde son statut. {{name}} confirmera sa nouvelle pièce dans son espace.',
  'bo.enter.note.bank.control':
    'L’ordre est déjà envoyé : la souscription garde son statut. {{name}} confirmera le compte dans son espace ; la ligne 12 du contrôle l’attend.',
  'bo.enter.note.bank':
    'L’ordre est déjà envoyé : la souscription garde son statut. {{name}} confirmera le compte dans son espace.',
  'bo.enter.done.identity': 'Identité et pièce d’identité enregistrées',
  'bo.enter.done.bank': 'Coordonnées bancaires enregistrées',
  'bo.enter.done.text.identity.f':
    'Pour le compte de {{name}}. Elle confirmera sa nouvelle pièce dans son espace ; la souscription reste « {{status}} ».',
  'bo.enter.done.text.identity.m':
    'Pour le compte de {{name}}. Il confirmera sa nouvelle pièce dans son espace ; la souscription reste « {{status}} ».',
  'bo.enter.done.text.bank.f':
    'Pour le compte de {{name}}. Elle le confirmera dans son espace ; la souscription reste « {{status}} ».',
  'bo.enter.done.text.bank.m':
    'Pour le compte de {{name}}. Il le confirmera dans son espace ; la souscription reste « {{status}} ».',
  'bo.enter.done.text.bank.code.f':
    'Pour le compte de {{name}}. Elle le confirmera avec un code dans son espace ; la souscription reste « {{status}} ».',
  'bo.enter.done.text.bank.code.m':
    'Pour le compte de {{name}}. Il le confirmera avec un code dans son espace ; la souscription reste « {{status}} ».',
  'bo.error.invalid.idDocument.type.required': 'Choisissez le type de pièce.',
  'bo.error.invalid.idDocument.number.required': 'Saisissez le numéro de la pièce.',
  'bo.error.invalid.idDocument.issuingCountry.required': 'Choisissez le pays de délivrance.',
  'bo.error.invalid.idDocument.issuedOn.required': 'Saisissez la date de délivrance.',
  'bo.error.invalid.idDocument.issuedOn.invalid':
    'Saisissez la date de délivrance au format jj/mm/aaaa.',
  'bo.error.invalid.idDocument.issuedOn.future':
    'La date de délivrance ne peut pas être après aujourd’hui.',
  'bo.error.invalid.idDocument.expiresOn.required': 'Saisissez la date d’expiration.',
  'bo.error.invalid.idDocument.expiresOn.invalid':
    'Saisissez la date d’expiration au format jj/mm/aaaa.',
  'bo.error.invalid.idDocument.expiresOn.before':
    'La date d’expiration vient après la date de délivrance.',
  'bo.error.invalid.number.too_long': 'Le numéro de la pièce compte 40 caractères au plus.',
  'bo.error.invalid.civility.required': 'Choisissez la civilité.',
  'bo.error.invalid.lastName.required': 'Saisissez le nom.',
  'bo.error.invalid.lastName.too_long': 'Le nom compte 100 caractères au plus.',
  'bo.error.invalid.birthName.required': 'Saisissez le nom de naissance.',
  'bo.error.invalid.birthName.too_long': 'Le nom de naissance compte 100 caractères au plus.',
  'bo.error.invalid.firstNames.required': 'Saisissez les prénoms.',
  'bo.error.invalid.firstNames.too_long': 'Les prénoms comptent 200 caractères au plus.',
  'bo.error.invalid.birthDate.required': 'Saisissez la date de naissance.',
  'bo.error.invalid.birthDate.invalid': 'Saisissez la date de naissance au format jj/mm/aaaa.',
  'bo.error.invalid.birthDate.future': 'La date de naissance ne peut pas être après aujourd’hui.',
  'bo.error.invalid.birthCountry.required': 'Choisissez le pays de naissance.',
  'bo.error.invalid.birthCommune.required': 'Choisissez la commune de naissance.',
  'bo.error.invalid.birthPlace.required': 'Saisissez la ville de naissance.',
  'bo.error.invalid.birthPlace.too_long': 'La ville de naissance compte 100 caractères au plus.',
  'bo.error.invalid.nationality.required': 'Choisissez la nationalité.',
  'bo.error.invalid.other.required': 'Dites si la personne a une autre nationalité.',
  'bo.error.invalid.nationality2.required': 'Choisissez l’autre nationalité.',
  'bo.error.invalid.nationality2.same': 'L’autre nationalité diffère de la première.',
  'bo.error.invalid.iban.required': 'Saisissez l’IBAN.',
  'bo.error.invalid.iban.check': 'Cet IBAN n’est pas valide : vérifiez-le sur le RIB.',
  'bo.error.invalid.bic.required': 'Saisissez le BIC.',
  'bo.error.invalid.bic.format': 'Le BIC compte 8 ou 11 lettres et chiffres.',
  'bo.error.invalid.accountHolder.required': 'Saisissez le titulaire du compte.',
  'bo.error.invalid.accountHolder.too_long': 'Le titulaire compte 200 caractères au plus.',
} as const

export const enterIdentityEn: Record<keyof typeof enterIdentityFr, string> = {
  'bo.enter.entry.identity': 'Identity and identity document',
  'bo.enter.entry.bank': 'Bank details',
  'bo.enter.legend.identity': 'Identity document',
  'bo.enter.legend.bank': 'Account on file',
  'bo.enter.today.identity':
    'Document on file today: {{type}} no. {{number}}, valid until {{date}}.',
  'bo.enter.today.identity.expired':
    'Document on file today: {{type}} no. {{number}}, expired on {{date}}.',
  'bo.enter.today.identity.none': 'No identity document on file today.',
  'bo.enter.identity.lower.identity_card': 'national identity card',
  'bo.enter.identity.lower.passport': 'passport',
  'bo.enter.identity.lower.residence_permit': 'residence permit',
  'bo.enter.today.person.same': 'On file today: unchanged, as the fields below.',
  'bo.enter.today.person.f': 'On file today: {{name}}, born on {{date}}.',
  'bo.enter.today.person.m': 'On file today: {{name}}, born on {{date}}.',
  'bo.enter.today.person.nodate': 'On file today: {{name}}.',
  'bo.enter.today.person.none': 'No identity on file today.',
  'bo.enter.identity.first.help': 'In the order of the document.',
  'bo.enter.identity.other.f': 'Does she have another nationality?',
  'bo.enter.identity.other.m': 'Does he have another nationality?',
  'bo.enter.identity.third': 'The file also keeps the {{nationality}} nationality.',
  'bo.enter.file.filed.two': 'Front and back, filed by you',
  'bo.enter.file.filed.one': 'Identity page, filed by you',
  'bo.enter.today.bank': 'On file today: {{iban}}, in the name of {{holder}}.',
  'bo.enter.today.bank.none': 'No account on file today.',
  'bo.enter.today.bank.unnamed': 'On file today: {{iban}}, with no account holder.',
  'bo.enter.why.piece': 'The piece received is required: drop it first.',
  'bo.enter.civility.Mme': 'Mrs',
  'bo.enter.civility.M': 'Mr',
  'bo.enter.bank.hint': 'A change of account is sensitive: {{name}} confirms it in their space.',
  'bo.enter.bank.hint.code':
    'A change of account is sensitive: {{name}} confirms it with a code in their space, then the task “Validate the bank account” opens in the middle office.',
  'bo.enter.bank.transfer': 'This order is paid by transfer: nothing changes for it.',
  'bo.enter.bank.debit.f':
    'This order is paid by direct debit: when {{name}} confirms the change, the mandate on the former account ends. She will sign a new mandate once the new account is validated.',
  'bo.enter.bank.debit.code.f':
    'This order is paid by direct debit: when {{name}} confirms the change by code, the mandate on the former account ends. She will sign a new mandate once the new account is validated.',
  'bo.enter.bank.debit.m':
    'This order is paid by direct debit: when {{name}} confirms the change, the mandate on the former account ends. He will sign a new mandate once the new account is validated.',
  'bo.enter.bank.debit.code.m':
    'This order is paid by direct debit: when {{name}} confirms the change by code, the mandate on the former account ends. He will sign a new mandate once the new account is validated.',
  'bo.enter.bank.debit.collected':
    'The direct debit of this order is already collected: nothing changes for it.',
  'bo.enter.note.identity.control':
    'The order is already sent: the subscription keeps its status. {{name}} will confirm the new document in their space; line 12 of the check waits for it.',
  'bo.enter.note.identity':
    'The order is already sent: the subscription keeps its status. {{name}} will confirm the new document in their space.',
  'bo.enter.note.bank.control':
    'The order is already sent: the subscription keeps its status. {{name}} will confirm the account in their space; line 12 of the check waits for it.',
  'bo.enter.note.bank':
    'The order is already sent: the subscription keeps its status. {{name}} will confirm the account in their space.',
  'bo.enter.done.identity': 'Identity and identity document saved',
  'bo.enter.done.bank': 'Bank details saved',
  'bo.enter.done.text.identity.f':
    'On behalf of {{name}}. She will confirm the new document in her space; the subscription stays “{{status}}”.',
  'bo.enter.done.text.identity.m':
    'On behalf of {{name}}. He will confirm the new document in his space; the subscription stays “{{status}}”.',
  'bo.enter.done.text.bank.f':
    'On behalf of {{name}}. She will confirm it in her space; the subscription stays “{{status}}”.',
  'bo.enter.done.text.bank.m':
    'On behalf of {{name}}. He will confirm it in his space; the subscription stays “{{status}}”.',
  'bo.enter.done.text.bank.code.f':
    'On behalf of {{name}}. She will confirm it with a code in her space; the subscription stays “{{status}}”.',
  'bo.enter.done.text.bank.code.m':
    'On behalf of {{name}}. He will confirm it with a code in his space; the subscription stays “{{status}}”.',
  'bo.error.invalid.idDocument.type.required': 'Choose the type of document.',
  'bo.error.invalid.idDocument.number.required': 'Enter the document’s number.',
  'bo.error.invalid.idDocument.issuingCountry.required': 'Choose the issuing country.',
  'bo.error.invalid.idDocument.issuedOn.required': 'Enter the date of issue.',
  'bo.error.invalid.idDocument.issuedOn.invalid': 'Enter the date of issue as dd/mm/yyyy.',
  'bo.error.invalid.idDocument.issuedOn.future': 'The date of issue cannot be after today.',
  'bo.error.invalid.idDocument.expiresOn.required': 'Enter the expiry date.',
  'bo.error.invalid.idDocument.expiresOn.invalid': 'Enter the expiry date as dd/mm/yyyy.',
  'bo.error.invalid.idDocument.expiresOn.before': 'The expiry date comes after the date of issue.',
  'bo.error.invalid.number.too_long': 'The document’s number has 40 characters at most.',
  'bo.error.invalid.civility.required': 'Choose the title.',
  'bo.error.invalid.lastName.required': 'Enter the last name.',
  'bo.error.invalid.lastName.too_long': 'The last name has 100 characters at most.',
  'bo.error.invalid.birthName.required': 'Enter the birth name.',
  'bo.error.invalid.birthName.too_long': 'The birth name has 100 characters at most.',
  'bo.error.invalid.firstNames.required': 'Enter the first names.',
  'bo.error.invalid.firstNames.too_long': 'The first names have 200 characters at most.',
  'bo.error.invalid.birthDate.required': 'Enter the date of birth.',
  'bo.error.invalid.birthDate.invalid': 'Enter the date of birth as dd/mm/yyyy.',
  'bo.error.invalid.birthDate.future': 'The date of birth cannot be after today.',
  'bo.error.invalid.birthCountry.required': 'Choose the country of birth.',
  'bo.error.invalid.birthCommune.required': 'Choose the commune of birth.',
  'bo.error.invalid.birthPlace.required': 'Enter the city of birth.',
  'bo.error.invalid.birthPlace.too_long': 'The city of birth has 100 characters at most.',
  'bo.error.invalid.nationality.required': 'Choose the nationality.',
  'bo.error.invalid.other.required': 'Say whether the person has another nationality.',
  'bo.error.invalid.nationality2.required': 'Choose the other nationality.',
  'bo.error.invalid.nationality2.same': 'The other nationality differs from the first.',
  'bo.error.invalid.iban.required': 'Enter the IBAN.',
  'bo.error.invalid.iban.check': 'This IBAN is not valid: check it on the RIB.',
  'bo.error.invalid.bic.required': 'Enter the BIC.',
  'bo.error.invalid.bic.format': 'The BIC has 8 or 11 letters and digits.',
  'bo.error.invalid.accountHolder.required': 'Enter the account holder.',
  'bo.error.invalid.accountHolder.too_long': 'The account holder has 200 characters at most.',
}
