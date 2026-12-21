/**
 * The steps of J8 and J9 (PRD 50, step G3), played once for everyone between two resets, as the
 * owner validated them on 7 December 2026; J8's example on QP 2020, the owner, 8 December 2026.
 */
export const demoJourneyGroupFr = {
  // J8 · Annoncer et payer une distribution (Sarah Benali, Camille Vasseur, Julien Abadie).
  'demo.journey.J8.step.1':
    'Annoncez une distribution : dans l’exemple, celle de Qorval Patrimoine 2020, reportée par la société de gestion, de nouveau annoncée avec son avis. Ouvrez-la ensuite, puis confirmez son montant par part : les droits de chaque porteur sont calculés.',
  'demo.journey.J8.step.1.label': 'Middle office : annoncer et confirmer',
  'demo.journey.J8.step.2':
    'Vous êtes Camille Vasseur, porteuse de parts du fonds. La distribution figure sur votre accueil et dans votre calendrier : ouvrez son détail.',
  'demo.journey.J8.step.2.label': 'Cliente : voir la distribution',
  'demo.journey.J8.step.3':
    'Vous êtes Julien Abadie, son conseiller. Ouvrez l’agenda du cabinet : la distribution y figure pour vos clients porteurs.',
  'demo.journey.J8.step.3.label': 'Conseiller : la voir dans l’agenda',
  'demo.journey.J8.step.4':
    'Payez la distribution depuis sa page, sans attendre son échéance : la démonstration ouvre le paiement dès la confirmation. Les virements aux porteurs sont simulés.',
  'demo.journey.J8.step.4.label': 'Middle office : payer',
  'demo.journey.J8.step.5':
    'Ouvrez l’historique de vos opérations : le montant reçu y figure, et vos chiffres en tiennent compte.',
  'demo.journey.J8.step.5.label': 'Cliente : voir le montant reçu',
  'demo.journey.J8.step.1.validated': 'Étape validée : la distribution est confirmée.',
  'demo.journey.J8.step.2.validated': 'Étape validée : la distribution est vue.',
  'demo.journey.J8.step.3.validated': 'Étape validée : l’agenda est vu.',
  'demo.journey.J8.step.4.validated': 'Étape validée : la distribution est payée.',
  'demo.journey.J8.step.5.validated': 'Étape validée : le montant reçu est vu.',
  'demo.journey.J8.seen.1': 'Une distribution annoncée, puis confirmée avec son avis.',
  'demo.journey.J8.seen.2': 'La même échéance vue par la cliente et par son conseiller.',
  'demo.journey.J8.seen.3': 'Le paiement simulé, puis le montant reçu par la cliente.',
  // J9 · Rémunérer un cabinet pour un trimestre (Sarah Benali, Nadia Ferrand, Théo Mallet).
  'demo.journey.J9.step.1':
    'Lancez le trimestre à calculer, le troisième de 2026, puis lisez l’aperçu : chaque ligne, et celle qui est retenue avec son motif. Émettez ensuite les relevés.',
  'demo.journey.J9.step.1.label': 'Middle office : lancer le trimestre',
  'demo.journey.J9.step.2':
    'Vous êtes Nadia Ferrand, dirigeante d’Hélianthe Patrimoine. Ouvrez le relevé du trimestre : son montant, ses lignes, et ce qui retient son paiement.',
  'demo.journey.J9.step.2.label': 'Cabinet : lire le relevé',
  'demo.journey.J9.step.3':
    'L’attestation annuelle retient le paiement. Complétez-la : enregistrez la revue des foyers qui n’en ont pas, cochez les services rendus, puis signez-la avec le code reçu dans la boîte de démonstration et envoyez-la. Validez ensuite la facture établie par 1vest au nom du cabinet.',
  'demo.journey.J9.step.3.label': 'Cabinet : attester et valider',
  'demo.journey.J9.step.4':
    'Vous êtes Théo Mallet, au middle office. Ouvrez le relevé, approuvez-le, puis payez-le : le virement au cabinet est simulé.',
  'demo.journey.J9.step.4.label': 'Middle office : approuver et payer',
  'demo.journey.J9.step.5': 'Vous êtes Nadia Ferrand. Ouvrez le relevé : il est payé.',
  'demo.journey.J9.step.5.label': 'Cabinet : voir « Payé »',
  'demo.journey.J9.step.1.validated': 'Étape validée : les relevés du trimestre sont émis.',
  'demo.journey.J9.step.2.validated': 'Étape validée : le relevé est lu.',
  'demo.journey.J9.step.3.validated':
    'Étape validée : l’attestation est envoyée et la facture validée.',
  'demo.journey.J9.step.4.validated': 'Étape validée : le relevé est payé.',
  'demo.journey.J9.step.5.validated': 'Étape validée : le paiement est vu.',
  'demo.journey.J9.seen.1': 'Le calcul d’un trimestre de rétrocessions, ligne par ligne.',
  'demo.journey.J9.seen.2': 'Le relevé, l’attestation annuelle et la facture côté cabinet.',
  'demo.journey.J9.seen.3': 'L’approbation et le paiement simulé au cabinet.',
  // Once played, read until the next reset (PRD 6.6, « Lire le parcours »): nothing to do.
  'demo.journey.J8.read.step.1':
    'Un groupe a déjà joué ce parcours : vous lisez ce qu’il a produit. Vous êtes Sarah Benali, au middle office. La page de la distribution montre son montant par part, son avis et les droits de chaque porteur.',
  'demo.journey.J8.read.step.1.label': 'Middle office : lire la distribution',
  'demo.journey.J8.read.step.2':
    'Vous êtes Camille Vasseur, porteuse de parts du fonds. Le détail de la distribution est ouvert depuis votre calendrier.',
  'demo.journey.J8.read.step.2.label': 'Cliente : voir la distribution',
  'demo.journey.J8.read.step.3':
    'Vous êtes Julien Abadie, son conseiller. Ouvrez l’agenda du cabinet : la distribution y figure pour vos clients porteurs.',
  'demo.journey.J8.read.step.3.label': 'Conseiller : la voir dans l’agenda',
  'demo.journey.J8.read.step.4':
    'De retour au middle office, la page de la distribution montre son paiement : les virements simulés aux porteurs.',
  'demo.journey.J8.read.step.4.label': 'Middle office : voir le paiement',
  'demo.journey.J8.read.step.5':
    'Vous êtes Camille Vasseur. Ouvrez l’historique de vos opérations : le montant reçu y figure.',
  'demo.journey.J8.read.step.5.label': 'Cliente : voir le montant reçu',
  'demo.journey.J9.read.step.1':
    'Un groupe a déjà joué ce parcours : vous lisez ce qu’il a produit. Vous êtes Sarah Benali, au middle office. Le relevé d’Hélianthe Patrimoine pour le troisième trimestre 2026 montre chaque ligne calculée.',
  'demo.journey.J9.read.step.1.label': 'Middle office : lire le relevé émis',
  'demo.journey.J9.read.step.2':
    'Vous êtes Nadia Ferrand, dirigeante d’Hélianthe Patrimoine. Le relevé du trimestre est ouvert : son montant et ses lignes.',
  'demo.journey.J9.read.step.2.label': 'Cabinet : lire le relevé',
  'demo.journey.J9.read.step.3':
    'Sur le même relevé, l’attestation annuelle envoyée et la facture validée : plus rien ne retenait son paiement.',
  'demo.journey.J9.read.step.3.label': 'Cabinet : l’attestation et la facture',
  'demo.journey.J9.read.step.4':
    'Vous êtes Théo Mallet, au middle office. Le relevé montre son approbation et son paiement simulé au cabinet.',
  'demo.journey.J9.read.step.4.label': 'Middle office : l’approbation et le paiement',
  'demo.journey.J9.read.step.5': 'Vous êtes Nadia Ferrand. Le relevé est payé.',
  'demo.journey.J9.read.step.5.label': 'Cabinet : voir « Payé »',
}

export const demoJourneyGroupEn: Record<keyof typeof demoJourneyGroupFr, string> = {
  'demo.journey.J8.step.1':
    'Announce a distribution: in the example, Qorval Patrimoine 2020’s, put off by the management company, announced again with its notice. Then open it and confirm its amount per unit: each holder’s entitlement is computed.',
  'demo.journey.J8.step.1.label': 'Middle office: announce and confirm',
  'demo.journey.J8.step.2':
    'You are Camille Vasseur, who holds units of the fund. The distribution is on your home page and in your calendar: open its detail.',
  'demo.journey.J8.step.2.label': 'Client: see the distribution',
  'demo.journey.J8.step.3':
    'You are Julien Abadie, her adviser. Open the firm’s agenda: the distribution is there for your clients who hold the fund.',
  'demo.journey.J8.step.3.label': 'Adviser: see it in the agenda',
  'demo.journey.J8.step.4':
    'Pay the distribution from its page, without waiting for its due date: the demonstration opens the payment once it is confirmed. The transfers to the holders are simulated.',
  'demo.journey.J8.step.4.label': 'Middle office: pay',
  'demo.journey.J8.step.5':
    'Open your operations history: the amount received is there, and your figures include it.',
  'demo.journey.J8.step.5.label': 'Client: see the amount received',
  'demo.journey.J8.step.1.validated': 'Step validated: the distribution is confirmed.',
  'demo.journey.J8.step.2.validated': 'Step validated: the distribution is seen.',
  'demo.journey.J8.step.3.validated': 'Step validated: the agenda is seen.',
  'demo.journey.J8.step.4.validated': 'Step validated: the distribution is paid.',
  'demo.journey.J8.step.5.validated': 'Step validated: the amount received is seen.',
  'demo.journey.J8.seen.1': 'A distribution announced, then confirmed with its notice.',
  'demo.journey.J8.seen.2': 'The same event seen by the client and by her adviser.',
  'demo.journey.J8.seen.3': 'The simulated payment, then the amount the client received.',
  'demo.journey.J9.step.1':
    'Launch the quarter to compute, 2026’s third, then read the preview: each line, and the one held back with its reason. Then issue the statements.',
  'demo.journey.J9.step.1.label': 'Middle office: launch the quarter',
  'demo.journey.J9.step.2':
    'You are Nadia Ferrand, head of Hélianthe Patrimoine. Open the quarter’s statement: its amount, its lines, and what holds its payment.',
  'demo.journey.J9.step.2.label': 'Firm: read the statement',
  'demo.journey.J9.step.3':
    'The yearly attestation holds the payment. Complete it: record the review of the households that have none, tick the services given, then sign it with the code received in the demonstration mailbox and send it. Then validate the invoice 1vest drew up in the firm’s name.',
  'demo.journey.J9.step.3.label': 'Firm: attest and validate',
  'demo.journey.J9.step.4':
    'You are Théo Mallet, in the middle office. Open the statement, approve it, then pay it: the transfer to the firm is simulated.',
  'demo.journey.J9.step.4.label': 'Middle office: approve and pay',
  'demo.journey.J9.step.5': 'You are Nadia Ferrand. Open the statement: it is paid.',
  'demo.journey.J9.step.5.label': 'Firm: see “Paid”',
  'demo.journey.J9.step.1.validated': 'Step validated: the quarter’s statements are issued.',
  'demo.journey.J9.step.2.validated': 'Step validated: the statement is read.',
  'demo.journey.J9.step.3.validated':
    'Step validated: the attestation is sent and the invoice validated.',
  'demo.journey.J9.step.4.validated': 'Step validated: the statement is paid.',
  'demo.journey.J9.step.5.validated': 'Step validated: the payment is seen.',
  'demo.journey.J9.seen.1': 'A quarter of retrocessions computed, line by line.',
  'demo.journey.J9.seen.2':
    'The statement, the yearly attestation and the invoice, on the firm’s side.',
  'demo.journey.J9.seen.3': 'The approval and the simulated payment to the firm.',
  'demo.journey.J8.read.step.1':
    'A group has already played this journey: you read what it produced. You are Sarah Benali, in the middle office. The distribution’s page shows its amount per unit, its notice and each holder’s entitlement.',
  'demo.journey.J8.read.step.1.label': 'Middle office: read the distribution',
  'demo.journey.J8.read.step.2':
    'You are Camille Vasseur, who holds units of the fund. The distribution’s detail is open from your calendar.',
  'demo.journey.J8.read.step.2.label': 'Client: see the distribution',
  'demo.journey.J8.read.step.3':
    'You are Julien Abadie, her adviser. Open the firm’s agenda: the distribution is there for your clients who hold the fund.',
  'demo.journey.J8.read.step.3.label': 'Adviser: see it in the agenda',
  'demo.journey.J8.read.step.4':
    'Back in the middle office, the distribution’s page shows its payment: the simulated transfers to the holders.',
  'demo.journey.J8.read.step.4.label': 'Middle office: see the payment',
  'demo.journey.J8.read.step.5':
    'You are Camille Vasseur. Open your operations history: the amount received is there.',
  'demo.journey.J8.read.step.5.label': 'Client: see the amount received',
  'demo.journey.J9.read.step.1':
    'A group has already played this journey: you read what it produced. You are Sarah Benali, in the middle office. Hélianthe Patrimoine’s statement for 2026’s third quarter shows each line computed.',
  'demo.journey.J9.read.step.1.label': 'Middle office: read the statement issued',
  'demo.journey.J9.read.step.2':
    'You are Nadia Ferrand, head of Hélianthe Patrimoine. The quarter’s statement is open: its amount and its lines.',
  'demo.journey.J9.read.step.2.label': 'Firm: read the statement',
  'demo.journey.J9.read.step.3':
    'On the same statement, the yearly attestation sent and the invoice validated: nothing held its payment any more.',
  'demo.journey.J9.read.step.3.label': 'Firm: the attestation and the invoice',
  'demo.journey.J9.read.step.4':
    'You are Théo Mallet, in the middle office. The statement shows its approval and its simulated payment to the firm.',
  'demo.journey.J9.read.step.4.label': 'Middle office: the approval and the payment',
  'demo.journey.J9.read.step.5': 'You are Nadia Ferrand. The statement is paid.',
  'demo.journey.J9.read.step.5.label': 'Firm: see “Paid”',
}
