import type { JSX } from '@solidjs/web'
import { createEffect, For, onCleanup, snapshot } from 'solid-js'
import type { NetWorthPoint } from '@types'
import { useElementSize } from '@composables/useElementSize'
import { createNetWorthChart } from './createNetWorthChart'
import { buildNetWorthChartModel } from './netWorthChartModel'

function removeTooltips(wrapper: HTMLElement | undefined): void {
  wrapper?.querySelectorAll('[data-slot="chart-tooltip"]').forEach((el) => el.remove())
}

const LEGEND = [
  { label: 'Net worth', swatch: 'h-0.5 w-5 bg-foreground' },
  {
    label: 'Assets',
    swatch: 'h-3 w-5 border border-[var(--chart-2,#22c55e)] bg-[var(--chart-2,#22c55e)]/25',
  },
  { label: 'Debts', swatch: 'h-3 w-5 border border-dashed border-destructive bg-destructive/25' },
]

export default function NetWorthChart(props: { points: NetWorthPoint[]; dataTestId?: string }): JSX.Element {
  let svgEl: SVGSVGElement | undefined
  let wrapperEl: HTMLDivElement | undefined
  const [size, attachSizeRef] = useElementSize()

  // Copy the points in compute: they come from query data, and while that query refetches a read
  // of the live array in the (untracked) apply phase throws PENDING_ASYNC_UNTRACKED_READ and halts
  // every reactive update on the page. In compute the read waits for the refetch instead.
  createEffect(
    () => ({ points: snapshot(props.points), width: size().w }),
    ({ points, width }) => {
      const el = svgEl
      if (!el || !points?.length || width <= 0) {
        if (el && !points?.length) {
          el.innerHTML = ''
          removeTooltips(wrapperEl)
        }
        return
      }
      createNetWorthChart(el, buildNetWorthChartModel(points))
    },
  )

  onCleanup(() => removeTooltips(wrapperEl))

  return (
    <div
      ref={(el) => {
        wrapperEl = el
        attachSizeRef(el)
      }}
      class="relative w-full text-foreground"
    >
      <svg
        ref={(el) => {
          svgEl = el
        }}
        role="img"
        aria-label="Net worth over time: net worth line, assets above zero, debts below zero"
        data-testid={`${props.dataTestId ?? 'net-worth-chart'}-svg`}
        class="block w-full"
      />
      <ul class="mt-2 flex flex-wrap gap-4 text-xs text-muted-foreground" aria-hidden="true">
        <For each={LEGEND}>
          {(l) => (
            <li class="flex items-center gap-1.5">
              <span class={l.swatch} />
              {l.label}
            </li>
          )}
        </For>
      </ul>
    </div>
  )
}
