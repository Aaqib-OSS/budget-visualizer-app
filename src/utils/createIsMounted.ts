import { onCleanup } from 'solid-js'

/**
 * Returns a check that is `true` until the calling owner (component or hook) is
 * disposed.
 *
 * solid-query 6's `mutate()` returns a promise, and a `.then` on it runs even
 * after the component that called it has unmounted. v5's per-call `onSuccess`
 * was dropped on unmount. Guard follow-ups that navigate or close (`history.back()`,
 * `navigate()`) with this, so a save that lands after the user has moved on
 * doesn't pull them off the page they went to.
 */
export function createIsMounted(): () => boolean {
  let mounted = true
  onCleanup(() => {
    mounted = false
  })
  return () => mounted
}
