/**
 * HEIC and HEIF photos (an iPhone's camera) in every drop zone that takes a JPEG (#887, the
 * owner's decision of 14 December 2026, D0's FileDrop rule « PDF, JPEG, PNG, HEIC »): converted
 * to JPEG in the browser before they are sent, so `core`, which stores PDF, JPEG and PNG only,
 * and the viewers see a JPEG. The converter (libheif, compiled to WebAssembly) loads only when
 * such a photo is dropped.
 */
export const HEIC_ACCEPT = 'image/heic,image/heif,.heic,.heif'

/** A HEIC or HEIF file, by its type or, when the browser gives none, by its extension. */
export function isHeicFile(file: { name: string; type: string }): boolean {
  return /^image\/hei[cf](-sequence)?$/i.test(file.type) || /\.hei[cf]$/i.test(file.name)
}

/**
 * iOS and iPadOS hand a library photo to a page as a JPEG themselves while the picker does not
 * name HEIC: there, the picker is left as it is, and the conversion is the system's.
 */
export function convertsItself(
  nav:
    | { userAgent: string; platform?: string; maxTouchPoints?: number }
    | undefined = typeof navigator === 'undefined' ? undefined : navigator,
): boolean {
  if (!nav) return false
  return (
    /iPad|iPhone|iPod/.test(nav.userAgent) ||
    (nav.platform === 'MacIntel' && (nav.maxTouchPoints ?? 0) > 1)
  )
}

/**
 * A picker's `accept` that takes JPEG takes HEIC too, converted before it goes; read in the
 * browser only (on a click or a drop), never while rendering, so the page served and the page
 * hydrated agree.
 */
export function withHeic(accept?: string, iosLike = convertsItself()): string | undefined {
  if (!accept?.trim() || iosLike) return accept
  const parts = accept.split(',').map((part) => part.trim().toLowerCase())
  if (!parts.includes('image/jpeg') || parts.includes('image/heic')) return accept
  return `${accept},${HEIC_ACCEPT}`
}

/** « IMG_0412.HEIC » becomes « IMG_0412.jpg ». */
export function jpegName(name: string): string {
  return `${name.replace(/\.hei[cf]$/i, '')}.jpg`
}

/** The photo as a JPEG, or null when it cannot be read (a damaged or unsupported file). */
export async function heicToJpeg(file: File): Promise<File | null> {
  try {
    const { heicTo } = await import('heic-to/next')
    const blob = await heicTo({ blob: file, type: 'image/jpeg', quality: 0.9 })
    return new File([blob], jpegName(file.name), {
      type: 'image/jpeg',
      lastModified: file.lastModified,
    })
  } catch {
    return null
  }
}

/**
 * The files to send: each HEIC photo converted, the others as they are. A photo that cannot be
 * converted, or whose JPEG is past `maxBytes`, is refused, as a file the zone does not take.
 */
export async function convertHeic(
  files: File[],
  maxBytes?: number,
  convert: (file: File) => Promise<File | null> = heicToJpeg,
): Promise<{ files: File[]; refused: number }> {
  const out: File[] = []
  let refused = 0
  for (const file of files) {
    if (!isHeicFile(file)) {
      out.push(file)
      continue
    }
    const jpeg = await convert(file)
    if (!jpeg || (maxBytes !== undefined && jpeg.size > maxBytes)) refused++
    else out.push(jpeg)
  }
  return { files: out, refused }
}

/**
 * One file chosen in a plain picker: a HEIC photo as its JPEG, any other file as it is. A photo
 * that cannot be converted goes as it is, and `core` refuses it as the zone's text says.
 */
export async function jpegOf(file: File): Promise<File> {
  return isHeicFile(file) ? ((await heicToJpeg(file)) ?? file) : file
}
