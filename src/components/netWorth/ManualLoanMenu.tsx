import { Ellipsis } from '@lucide/solid'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@components/ui/dropdown-menu'
import type { JSX } from '@solidjs/web'

export type ManualLoanAction = 'upload' | 'details' | 'delete'

/** The ⋯ menu on a manual loan's Debts row: Upload history · Edit details · Delete. */
export default function ManualLoanMenu(props: {
  account: { id: number; name: string }
  onAction: (action: ManualLoanAction) => void
}): JSX.Element {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        class="text-muted-foreground hover:bg-accent hover:text-foreground inline-flex size-7 cursor-pointer items-center justify-center border-none bg-transparent"
        aria-label={`Actions for ${props.account.name}`}
        data-testid={`manual-loan-menu-${props.account.id}`}
      >
        <Ellipsis class="size-4" />
      </DropdownMenuTrigger>
      <DropdownMenuContent>
        <DropdownMenuItem
          onSelect={() => props.onAction('upload')}
          data-testid={`manual-loan-upload-${props.account.id}`}
        >
          Upload history
        </DropdownMenuItem>
        <DropdownMenuItem
          onSelect={() => props.onAction('details')}
          data-testid={`manual-loan-details-${props.account.id}`}
        >
          Edit details
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem
          onSelect={() => props.onAction('delete')}
          class="text-destructive data-[highlighted]:bg-destructive/10 data-[highlighted]:text-destructive"
          data-testid={`manual-loan-delete-${props.account.id}`}
        >
          Delete
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
