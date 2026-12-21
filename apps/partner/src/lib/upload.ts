// What the browser and the server share about a document sent to `core` (#185): no import of
// `core`'s client, so a client component may read it.

/** The most `core` takes (`MAX_UPLOAD_BYTES`): the bytes go to its signed URL from the browser. */
export const MAX_DOCUMENT_BYTES = 20 * 1024 * 1024

/** The types `core` accepts, as the drop zones say. */
export const ACCEPTED_DOCUMENTS = ['application/pdf', 'image/jpeg', 'image/png']

/** A document the browser sent to `core`'s signed URL (#185): its key, its type, its name. */
export type Uploaded = { key: string; mimeType: string; title: string }
