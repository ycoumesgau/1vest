/**
 * A path of this portal only, never another site: else the fallback. A browser reads `//host`
 * and `/\host` as another site, and drops a tab or a line break inside an address (so `/\t/host`
 * is `//host`): a backslash or a control character is refused anywhere in it.
 */
export function ownPath(value: string | null | undefined, fallback = '/') {
  if (!value?.startsWith('/') || value.startsWith('//')) return fallback
  // biome-ignore lint/suspicious/noControlCharactersInRegex: control characters are what it refuses.
  if (/[\\\u0000-\u001f\u007f]/.test(value)) return fallback
  return value
}
