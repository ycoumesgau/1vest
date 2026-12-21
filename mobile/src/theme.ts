// The kit's tokens for the native screens (light theme, `npm run sync`), and the fonts embedded
// by `expo-font` (`app.config.ts`): IBM Plex Sans (SIL Open Font License 1.1, `assets/fonts/OFL.txt`),
// each file named after its PostScript name, so that iOS and Android find it under one name.
import { tokens } from './generated/tokens'

export const colour = tokens.colour
export const space = tokens.space
export const radius = tokens.radius

export const font = {
  display: 'IBMPlexSans-Medm',
  displayStrong: 'IBMPlexSans-SmBld',
  text: 'IBMPlexSans',
  textStrong: 'IBMPlexSans-SmBld',
} as const

/** `--control-lg` and `--control-md` of the kit. */
export const control = { lg: 52, md: 44 } as const
