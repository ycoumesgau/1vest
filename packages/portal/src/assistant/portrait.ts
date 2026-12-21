/// <reference path="./images.d.ts" />
import portrait from '../../../ui/gallery/claire/claire-fond-clair-256.png'

/**
 * Claire's portrait, cropped to her face from the picture her video character was made from (`claire-fond-clair`, the name kept from D0 v35), the picture of the
 * chat's head, of each answer and of the companion's reduced form; the kit's gallery holds it
 * (`packages/ui/gallery/claire/`), and the portal's build serves it as one of its own assets.
 */
export const CLAIRE_PHOTO: string = typeof portrait === 'string' ? portrait : portrait.src

import still from '../../../ui/gallery/claire/claire-fond-marine-960.png'

/**
 * The picture her video character was made from, in its office (`claire-fond-marine`, the name kept
 * from D0 v35): the video's frame before its feed.
 */
export const CLAIRE_STILL: string = typeof still === 'string' ? still : still.src
