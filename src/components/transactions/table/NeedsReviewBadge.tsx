import { Badge } from '@components/ui/badge'

export default function NeedsReviewBadge(props: { id: number | undefined }) {
  return (
    <Badge
      variant="outline"
      class="ml-1 border-caution/50 text-caution-foreground"
      data-testid={`needs-review-${props.id}`}
    >
      Needs review
    </Badge>
  )
}
