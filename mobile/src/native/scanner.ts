// The phone's own scanner (VisionKit on iOS) through `react-native-document-scanner-plugin`: one
// page per call, cropped by the scanner, as a JPEG in base64. Null when the person cancelled.
import DocumentScanner, {
  ResponseType,
  ScanDocumentResponseStatus,
} from 'react-native-document-scanner-plugin'

/** JPEG quality of a page: legible for the automatic reading, light enough for the bridge. */
const QUALITY = 70

export async function scanOnePage(): Promise<string | null> {
  try {
    const result = await DocumentScanner.scanDocument({
      maxNumDocuments: 1,
      croppedImageQuality: QUALITY,
      responseType: ResponseType.Base64,
    })
    if (result.status !== ScanDocumentResponseStatus.Success) return null
    const image = result.scannedImages?.[0]
    // Some versions prefix a data URL: the bridge carries the bare base64.
    return image ? image.replace(/^data:image\/\w+;base64,/, '') : null
  } catch {
    return null
  }
}
