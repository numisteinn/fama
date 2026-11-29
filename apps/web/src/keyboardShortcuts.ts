import { Option } from "effect"
import { AppMessage } from "~/message"

const INTERACTIVE =
  "input, textarea, select, [contenteditable], button, a, [role=button], [role=slider], [role^=menuitem], [role=menu]"

const isBracketKey = (key: string) => key === "[" || key === "]"

const hasBlockedModifier = (event: KeyboardEvent): boolean => {
  if (event.metaKey) return true
  // Nordic, Icelandic, and German layouts type `[` and `]` with Option (altKey) or AltGr (ctrlKey + altKey).
  if (isBracketKey(event.key) && event.altKey) return false
  return event.ctrlKey || event.altKey
}

const takesShortcut = (event: Event): event is KeyboardEvent => {
  if (!(event instanceof KeyboardEvent)) return false
  if (event.defaultPrevented || event.isComposing || hasBlockedModifier(event)) return false
  return !(event.target instanceof Element && event.target.closest(INTERACTIVE))
}

const playbackMessage = (key: string): Option.Option<AppMessage> => {
  switch (key) {
    case " ":
      return Option.some(AppMessage.PressedPlayerShortcut({ shortcut: "Toggle" }))
    case "ArrowLeft":
      return Option.some(AppMessage.PressedPlayerShortcut({ shortcut: "Back" }))
    case "ArrowRight":
      return Option.some(AppMessage.PressedPlayerShortcut({ shortcut: "Forward" }))
    case "[":
      return Option.some(AppMessage.SteppedPlaybackSpeed({ direction: "Down" }))
    case "]":
      return Option.some(AppMessage.SteppedPlaybackSpeed({ direction: "Up" }))
    default:
      return Option.none()
  }
}

export const playerKeyMessage = (event: Event): Option.Option<AppMessage> => {
  if (!takesShortcut(event)) return Option.none()
  const message = playbackMessage(event.key)
  if (Option.isSome(message)) event.preventDefault()
  return message
}

export const globalKeyMessage = (
  event: Event,
  { canRead, canSearch }: { readonly canRead: boolean; readonly canSearch: boolean },
): Option.Option<AppMessage> => {
  if (!takesShortcut(event)) return Option.none()
  if (canRead && !event.repeat && event.key.toLowerCase() === "r") {
    event.preventDefault()
    return Option.some(AppMessage.ClickedToggleReader())
  }
  if (event.key === "?" && !event.repeat) {
    event.preventDefault()
    return Option.some(AppMessage.ToggledShortcuts())
  }
  if (event.key === "/" && canSearch) {
    const search = document.getElementById("library-search")
    if (search instanceof HTMLInputElement) {
      search.focus()
      if (document.activeElement === search) event.preventDefault()
    }
  }
  return Option.none()
}
