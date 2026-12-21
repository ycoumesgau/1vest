# HEIC photos, converted to JPEG in the browser

Status: accepted (2026-12-14), the owner's decision on #887 (« Accepter HEIC »).

## Context

D0's FileDrop rule reads « PDF, JPEG, PNG, HEIC », and an iPhone's photos are HEIC files.
`core` stores PDF, JPEG and PNG only (`checkUpload`), and the viewers show PDF and images, so a
HEIC photo dropped from a computer was refused, and the back office's drop zone (`enter.tsx`)
offered HEIC that `core` then refused.

## Decision

- A HEIC or HEIF photo is converted to JPEG in the browser, before it is sent: in the kit's
  `FileDrop`, for every zone, and in the plain document pickers (`jpegOf`). `core`, its checks,
  its storage and the viewers are unchanged: they only ever see a JPEG.
- A zone whose `accept` takes JPEG takes HEIC too (`withHeic`), set on the picker when it opens
  (never while rendering), but on iOS and iPadOS, which hand a library photo as a JPEG themselves
  while the picker does not name HEIC. A photo that cannot be converted, or whose JPEG is past
  the zone's size, is refused as a file the zone does not take. The latest drop wins: a photo
  converted late never replaces a file handed on since.
- The plain pickers keep their `accept`; a HEIC that reaches them (a computer's « All files »,
  a camera picker on a computer) is converted by `jpegOf`, else sent as it is for `core` to
  refuse.
- The converter is `heic-to` (libheif compiled to WebAssembly, LGPL-3.0), pinned in
  `packages/ui`, loaded only when such a photo is dropped (`import('heic-to/next')`).
- Texts name HEIC beside PDF, JPEG and PNG wherever a zone's text names the formats.

## How it is held

`packages/ui/src/heic.test.ts` (which files are converted, what is refused, the picker's
`accept`) and `packages/ui/src/filedrop.dom.test.tsx` (a HEIC photo dropped reaches `onFiles`
as a JPEG). The conversion itself runs in a browser only: it is not run by the tests.
