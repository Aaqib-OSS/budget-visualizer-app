import { Show } from 'solid-js'
import { Button } from '@components/ui/button'
import type { JSX } from '@solidjs/web'
import type { ItemWarning } from './netWorthPageUtils'

/**
 * One broken Item's warning, as a list item. With `onReconnect`, a login-needed warning gets a
 * Reconnect button for its Item; other error codes get none, since signing in again won't fix them.
 */
export default function ItemWarningRow(props: {
  warning: ItemWarning
  onReconnect?: (itemId: string) => void
  reconnectDisabled?: boolean
}): JSX.Element {
  return (
    <li
      class="text-caution-foreground flex items-center gap-2 text-sm font-medium"
      data-testid={`item-warning-${props.warning.itemId}`}
    >
      <span>
        <span aria-hidden="true">⚠</span> {props.warning.text}
      </span>
      <Show when={props.warning.loginRequired && props.onReconnect}>
        {(onReconnect) => (
          <Button
            size="sm"
            variant="outline"
            disabled={props.reconnectDisabled}
            onClick={() => onReconnect()(props.warning.itemId)}
            data-testid={`item-warning-reconnect-${props.warning.itemId}`}
          >
            Reconnect
          </Button>
        )}
      </Show>
    </li>
  )
}
