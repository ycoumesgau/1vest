// Claire in the portals (#436): what a portal's pages and its shell take, in the browser.
export { AssistantChat, CompanionMount, sourceLabel } from './chat'
export { ChatFollow } from './chat-follow'
export {
  type CopilotOffice,
  CopilotPanel,
  type DraftActions,
  DraftDone,
  type DraftOutcome,
  type DraftStatus,
} from './copilot'
export { AssistantPage, CopilotPage } from './pages'
export {
  ASSISTANT_BASE,
  AssistantProvider,
  type AssistantState,
  useAssistant,
  useAssistantMaybe,
} from './provider'
export { useVideo, useVideoMaybe, VIDEO_PAGE, type VideoApi, VideoProvider } from './video/provider'
export { VideoPage } from './video/screens'
