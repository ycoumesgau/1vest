import { NextResponse } from 'next/server'
import { askedHolder, fileLanding } from '@/lib/file-landing'

/** `core`'s `/file` notices open where their action is done (#920, `fileTarget`). */
export async function GET(request: Request) {
  return NextResponse.redirect(
    new URL(await fileLanding('file', askedHolder(request)), request.url),
  )
}
