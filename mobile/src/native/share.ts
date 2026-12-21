// Investor PRD 11.2, rule 5: a document opens in the portal's viewer; its download goes to the
// phone's own share sheet. The signed address lasts 300 seconds: it is fetched at once.
import { File, Paths } from 'expo-file-system'
import * as Sharing from 'expo-sharing'

export async function shareDocument(url: string): Promise<boolean> {
  try {
    if (!(await Sharing.isAvailableAsync())) return false
    const file = await File.downloadFileAsync(url, Paths.cache, { idempotent: true })
    try {
      await Sharing.shareAsync(file.uri)
    } finally {
      // Nothing of the space is kept on the phone once shared.
      file.delete()
    }
    return true
  } catch {
    return false
  }
}
