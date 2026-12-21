/**
 * Where the export's failure banner goes: above the filters, as BO-91's (D3 v168 `BO-91-etats`).
 * Here, not in the client module of « Exporter »: the server page imported it from there and got
 * a client reference, not the id, so the banner found no place.
 */
export const EXPORT_SLOT = 'bo51h-export-slot'
