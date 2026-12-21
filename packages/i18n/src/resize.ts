// ResizeHandle (D0 v142, D1 (suite) v24 `AssistantPoignee`, 6.190): the handle between the
// conversation (written or the call) and the view Claire drew, as the frames name it.

export const resizeFr = {
  'ui.resize.label': 'Largeur de la conversation et de la vue',
  'ui.resize.value': 'Conversation {{conv}} %, vue {{view}} %',
}

export const resizeEn: Record<keyof typeof resizeFr, string> = {
  'ui.resize.label': 'Width of the conversation and the view',
  'ui.resize.value': 'Conversation {{conv}}%, view {{view}}%',
}
