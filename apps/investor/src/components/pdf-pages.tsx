// The PDF reader is shared by the portals (`@1vest/portal/pdf`, #1241 point 8).
export {
  PDF_TIMEOUT_MS,
  type Pdf,
  PdfPage,
  type PdfState,
  sizedMeta,
  textOf,
  usePdf,
} from '@1vest/portal/pdf'

/** The address of a stored document's bytes, from the portal's origin (`documents/[id]/fichier`). */
export const fileOf = (documentId: string) => `/documents/${encodeURIComponent(documentId)}/fichier`
