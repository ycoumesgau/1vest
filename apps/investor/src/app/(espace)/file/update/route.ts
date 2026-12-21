import { NextResponse } from 'next/server'
import { askedHolder, fileLanding } from '@/lib/file-landing'

/** `core`'s `/file/update` notices open where their action is done (#920, `fileTarget`). */
export async function GET(request: Request) {
  return NextResponse.redirect(
    new URL(await fileLanding('update', askedHolder(request)), request.url),
  )
}
