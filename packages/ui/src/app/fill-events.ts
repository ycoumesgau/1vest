/**
 * « Remplir avec un exemple » (DL-08): the event the guide sends a field that keeps its value in
 * its own state, beside the hidden input that carries it in the form (a list with a search, a
 * phone, a place of birth). Its `detail` is the value to take, as the form would post it.
 */
export const FILL_EVENT = 'ez:fill'

/**
 * The same for a page that saves a block of the file as it is typed (INV-41 to INV-45): sent on
 * the window, its `detail` is `{ kind, data }`, the block's kind and the values to take.
 */
export const FILL_BLOCK_EVENT = 'ez:fill-block'
