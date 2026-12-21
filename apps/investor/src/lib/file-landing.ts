import { api, holderId } from './core'
import { readEntityUpdate } from './entities'
import { entityTarget, type FilePath, fallbackOf, fileTarget } from './file-target'
import { groupId } from './group'

/** A holder's id as `core` writes it: anything else in `?holder=` is ignored. */
const ID = /^[A-Za-z0-9_-]+$/

/**
 * Reads what `fileTarget` needs with the session (the same reads as INV-101's own: the holder,
 * then its file). A notice that names another holder than the session's own (`?holder=`, an
 * entity of its group: an LP signatory of two entities, #920 INV-A3b) opens that entity's file
 * (`entityTarget`), whose page asks `core` again whether the session may read it. A failure of
 * `core` lands on the page, whose error screen tells it, never on a bare error of the route.
 */
export async function fileLanding(path: FilePath, asked: string | null = null): Promise<string> {
  try {
    const holder = await holderId()
    if (asked && ID.test(asked) && asked !== holder) {
      const update = await readEntityUpdate(asked)
      return entityTarget(path, asked, Boolean(update?.mayAct))
    }
    const file = holder ? await api.file(holder) : null
    return fileTarget(path, { file, group: file ? false : (await groupId()) !== null })
  } catch {
    return asked && ID.test(asked) ? entityTarget(path, asked, false) : fallbackOf(path)
  }
}

/** The holder a file notice names (`core`'s `?holder=`), if any. */
export const askedHolder = (request: Request) => new URL(request.url).searchParams.get('holder')
