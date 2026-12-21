import type { Uploaded } from '../lib/upload'

// The browser's upload is the portals' own (`@1vest/portal/upload`), shared with the back office.
export { type Put, sendToCore, xhrPut } from '@1vest/portal/upload'

/** The hidden fields a form sends for an upload, read on the server by `uploadedIn`. */
export function carry(form: FormData, name: string, uploaded: Uploaded) {
  form.delete(name)
  form.set(`${name}Key`, uploaded.key)
  form.set(`${name}Type`, uploaded.mimeType)
  form.set(`${name}Title`, uploaded.title)
}
