import type { sayer } from './text'

type Sayer = Awaited<ReturnType<typeof sayer>>

/**
 * The words of the rail's reading (#933; D1 `Identite`, `IdentiteChamps`, `Coordonnees`,
 * `Banque`): the leads of a step that reads its piece, the piece's row, « saisir les informations
 * moi-même » and the fields' source. `g`: the holder's civility, for « obligée ».
 */
export function readerTexts(x: Sayer, g: 'f' | 'm', step: 'identity' | 'contact' = 'identity') {
  return {
    arrival: x.say(`inv.read.${step}.arrival`),
    reading: x.say(`inv.read.${step}.reading`),
    read: x.say(`inv.read.${step}.read`),
    row: x.say('inv.read.row'),
    count: {
      one: x.say('inv.read.count.one'),
      many: x.say('inv.read.count.many'),
      failed: x.say('inv.read.count.failed'),
    },
    pending: x.say('inv.read.pending'),
    note: x.say(`inv.read.note.${g}`),
    skip: x.say('inv.read.skip'),
    source: x.say('inv.read.source'),
    sr: x.say('inv.read.sr'),
  }
}
