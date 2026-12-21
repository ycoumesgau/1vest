// The lines of a subscription's history in the back office (D3 `BO-21-historique`): one text
// for each action `core` writes on an order's timeline, `bo.event.` and the action with its dots
// made underscores. A line with no text says its status, or its code (`History` in BO-21).
export const historyFr = {
  // A change of status, named by `core`'s move
  'bo.event.subscription_checked': 'Souscription validée par le middle office',
  'bo.event.subscription_rejected': 'Souscription refusée',
  'bo.event.subscription_approved':
    'Les deux validations sont passées, statut « En attente des fonds »',
  'bo.event.subscription_compliance_approved':
    'Dossier validé par la conformité, statut « En attente de signature »',
  'bo.event.subscription_funded': 'Fonds reçus, statut « À centraliser »',
  'bo.event.subscription_units_issued': 'Parts émises',
  'bo.event.subscription_info_requested': 'Demande ouverte, statut « En attente d’un élément »',
  'bo.event.subscription_info_received': 'Élément reçu, statut « À contrôler »',
  'bo.event.subscription_signature_invalidated':
    'Signature annulée : ordre corrigé, statut « En attente de signature »',
  'bo.event.subscription_taken_over': 'Souscription reprise par 1vest',
  'bo.event.subscription_vehicle_selected': 'Véhicule choisi',
  'bo.event.subscription_commitment_confirmed': 'Engagement confirmé',
  'bo.event.subscription_cancelled': 'Souscription annulée',
  'bo.event.subscription_withdrawn': 'Souscription annulée pendant le délai de rétractation',
  // A change of status named by the action itself
  'bo.event.subscription_send_back': 'Renvoyé au client par le conseiller',
  'bo.event.subscription_ask_change': 'Modification demandée par le client',
  'bo.event.subscription_invite': 'Invitation envoyée',
  'bo.event.subscription_start_kyb': 'Dossier de l’entité commencé',
  // A line that changes no status
  'bo.event.subscription_signature_added': 'Signature ajoutée',
  'bo.event.subscription_sent_for_confirmation':
    'Réponses saisies par le conseiller, envoyées au client pour confirmation',
  'bo.event.subscription_signature_code_sent': 'Code de signature envoyé',
  'bo.event.subscription_payment_method_changed': 'Mode de paiement changé',
  'bo.event.subscription_debit_exception_asked': 'Prélèvement au-dessus du seuil demandé',
  'bo.event.subscription_debit_exception_decided': 'Prélèvement au-dessus du seuil : décision',
  'bo.event.subscription_debit_exception_ended': 'Prélèvement au-dessus du seuil clos',
  'bo.event.subscription_funding_held': 'Règlement retenu : dossier à revoir',
  'bo.event.subscription_mandate_ended': 'Mandat de prélèvement clos',
  'bo.event.subscription_mandate_signed': 'Mandat de prélèvement signé',
  'bo.event.subscription_mandate_signed_offline': 'Mandat de prélèvement signé sur papier',
  'bo.event.subscription_document_page_reached': 'Document lu en partie',
  'bo.event.subscription_requirement_added': 'Pièce demandée',
  'bo.event.subscription_request_closed': 'Demande close',
  'bo.event.subscription_deleted': 'Brouillon supprimé',
} as const

export const historyEn: Record<keyof typeof historyFr, string> = {
  'bo.event.subscription_checked': 'Subscription approved by the middle office',
  'bo.event.subscription_rejected': 'Subscription rejected',
  'bo.event.subscription_approved': 'Both approvals given, status “Waiting for funds”',
  'bo.event.subscription_compliance_approved':
    'File approved by compliance, status “Waiting for signature”',
  'bo.event.subscription_funded': 'Funds received, status “To centralise”',
  'bo.event.subscription_units_issued': 'Units issued',
  'bo.event.subscription_info_requested': 'Request opened, status “Waiting for an item”',
  'bo.event.subscription_info_received': 'Item received, status “To check”',
  'bo.event.subscription_signature_invalidated':
    'Signature voided: order corrected, status “Waiting for signature”',
  'bo.event.subscription_taken_over': 'Subscription taken over by 1vest',
  'bo.event.subscription_vehicle_selected': 'Vehicle selected',
  'bo.event.subscription_commitment_confirmed': 'Commitment confirmed',
  'bo.event.subscription_cancelled': 'Subscription cancelled',
  'bo.event.subscription_withdrawn': 'Subscription cancelled within the withdrawal period',
  'bo.event.subscription_send_back': 'Sent back to the client by the adviser',
  'bo.event.subscription_ask_change': 'Change asked by the client',
  'bo.event.subscription_invite': 'Invitation sent',
  'bo.event.subscription_start_kyb': 'Entity’s file started',
  'bo.event.subscription_signature_added': 'Signature added',
  'bo.event.subscription_sent_for_confirmation':
    'Answers entered by the adviser, sent to the client to confirm',
  'bo.event.subscription_signature_code_sent': 'Signature code sent',
  'bo.event.subscription_payment_method_changed': 'Payment method changed',
  'bo.event.subscription_debit_exception_asked': 'Direct debit above the threshold asked',
  'bo.event.subscription_debit_exception_decided': 'Direct debit above the threshold: decision',
  'bo.event.subscription_debit_exception_ended': 'Direct debit above the threshold closed',
  'bo.event.subscription_funding_held': 'Payment held: file to review',
  'bo.event.subscription_mandate_ended': 'Direct debit mandate ended',
  'bo.event.subscription_mandate_signed': 'Direct debit mandate signed',
  'bo.event.subscription_mandate_signed_offline': 'Direct debit mandate signed on paper',
  'bo.event.subscription_document_page_reached': 'Document partly read',
  'bo.event.subscription_requirement_added': 'Document asked',
  'bo.event.subscription_request_closed': 'Request closed',
  'bo.event.subscription_deleted': 'Draft deleted',
}
