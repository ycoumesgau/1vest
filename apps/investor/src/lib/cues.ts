/**
 * The names of the gestures « Continuer » points at when a step is locked (D0 v150 ActionCue),
 * shared by a server page and its client panel: a constant a server component imports from a
 * 'use client' module would reach it as a client reference.
 */
export const KID_CUE = 'kid'
/** The identity piece's front, then its back (D1 `Identite`). */
export const ID_FRONT_CUE = 'id-front'
export const ID_BACK_CUE = 'id-back'
/** The proof of address, or a host's attestation (D1 `Coordonnees`). */
export const PROOF_CUE = 'proof'
/** The bank details (D1 `Banque`). */
export const RIB_CUE = 'rib'
