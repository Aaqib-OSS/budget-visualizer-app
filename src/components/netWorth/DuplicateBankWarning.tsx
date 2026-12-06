import { Button } from '@components/ui/button'
import { Label } from '@components/ui/label'
import type { JSX } from '@solidjs/web'

/**
 * Shown when the bank just linked is one that is already linked. Plaid bills per Item,
 * so a second link is a second subscription: "Link anyway" needs the box ticked first.
 */
export default function DuplicateBankWarning(props: {
  institution: string
  confirmed: boolean
  onConfirmedChange: (confirmed: boolean) => void
  pending: boolean
  onLinkAnyway: () => void
  onCancel: () => void
}): JSX.Element {
  return (
    <div class="flex flex-col gap-4" data-testid="link-account-duplicate">
      <p class="text-caution-foreground m-0 text-sm font-medium" role="alert">
        You already linked {props.institution}. Linking it again adds a second subscription. Link anyway?
      </p>
      <Label class="font-normal">
        <input
          type="checkbox"
          checked={props.confirmed}
          disabled={props.pending}
          onChange={(e) => props.onConfirmedChange(e.currentTarget.checked)}
          data-testid="link-account-duplicate-confirm"
        />
        <span>I understand this adds a second subscription</span>
      </Label>
      <div class="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Button
          variant="outline"
          disabled={props.pending}
          onClick={() => props.onCancel()}
          data-testid="link-account-duplicate-cancel"
        >
          Cancel
        </Button>
        <Button
          disabled={!props.confirmed || props.pending}
          onClick={() => props.onLinkAnyway()}
          data-testid="link-account-duplicate-link-anyway"
        >
          Link anyway
        </Button>
      </div>
    </div>
  )
}
