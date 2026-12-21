import type { Metadata } from 'next'
import { CapturePhone } from '@/components/capture/phone'
import { CAPTURE_TOKEN, openCapture } from '@/lib/capture'
import { askedKind, captureTexts } from '@/lib/capture-texts'
import { sayer } from '@/lib/text'
import { finishPhotos, preparePhoto, sendPhoto } from './actions'
import './capture.css'

// The token is in the address: no Referer carries it, and no robot keeps the page.
export const metadata: Metadata = {
  referrer: 'no-referrer',
  robots: { index: false, follow: false },
}

/**
 * MOB-06 « Photo depuis le téléphone » (investor PRD 1.13 rule 3, D1 `MPhoto`): the page the QR
 * code opens on the phone, outside any session. It shows only the kind of document asked; a link
 * spent, expired or unknown shows « Ce lien n'est plus valable », with no difference between them.
 */
export default async function Page({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params
  const x = await sayer()
  const link = CAPTURE_TOKEN.test(token) ? await openCapture(token) : null
  return (
    <CapturePhone
      photos={link?.photos ?? 0}
      gone={!link}
      send={{
        prepare: preparePhoto.bind(null, token),
        send: sendPhoto.bind(null, token),
        finish: finishPhotos.bind(null, token),
      }}
      texts={captureTexts(x, askedKind(link))}
      locale={x.l}
    />
  )
}
