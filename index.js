/**
 * Host half of the Daydream turn badge.
 *
 * The badge is a browser-only decoration. It reads the evolution console's
 * existing daydream read model over the same-origin HTTP API (`/dsh-evolution/api`)
 * and adds one `conversation.chat.turnTail` entry, so this half owns no route,
 * no service and no state: a profile bundle needs a Host module beside its
 * `./client` export, and an empty apply is the whole contract.
 */
export const name = 'dsh-daydream-badge'

/** The client half injects nothing; the turn-tail slot belongs to ui-chat. */
export const inject = []

export function apply() {}
