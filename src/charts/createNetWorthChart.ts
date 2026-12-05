import * as d3 from 'd3'
import { formatUsd, formatUsdCompact } from '@utils/formatUsd'
import {
  CHART_TOOLTIP_CLASS,
  hideChartTooltip,
  moveChartTooltipToPointer,
  setChartTooltipContent,
} from './chartTooltip'
import type { NetWorthChartModel, NetWorthDatum } from './netWorthChartModel'

const DAY_MS = 86_400_000

export function createNetWorthChart(el: SVGSVGElement, model: NetWorthChartModel): void {
  d3.select(el).selectAll('*').remove()
  const parentElement = el.parentElement
  if (!parentElement) return
  const parent = d3.select(parentElement)
  parent.selectAll('[data-slot="chart-tooltip"]').remove()
  if (model.netWorthLine.length === 0) return

  const parentWidth = parentElement.getBoundingClientRect().width
  const styles = getComputedStyle(el)
  const textColor = styles.getPropertyValue('color').trim() || '#a1a1aa'
  const gridColor = styles.getPropertyValue('--border').trim() || 'rgba(255,255,255,0.1)'
  const lineColor = styles.getPropertyValue('--foreground').trim() || textColor
  const assetsColor = styles.getPropertyValue('--chart-2').trim() || '#22c55e'
  const debtsColor = styles.getPropertyValue('--destructive').trim() || '#ef4444'

  const margin = { top: 8, right: 8, bottom: 30, left: 55 }
  const width = parentWidth - margin.left - margin.right
  const height = 280
  if (width <= 0) return

  const [first] = model.netWorthLine
  const last = model.netWorthLine.at(-1)
  if (!first || !last) return
  const x = d3.scaleUtc().range([0, width]).domain([first.date, last.date])
  const lo = Math.min(
    0,
    d3.min(model.debtsArea, (d) => d.value) ?? 0,
    d3.min(model.netWorthLine, (d) => d.value) ?? 0,
  )
  const hi = Math.max(
    0,
    d3.max(model.assetsArea, (d) => d.value) ?? 0,
    d3.max(model.netWorthLine, (d) => d.value) ?? 0,
  )
  const y = d3
    .scaleLinear()
    .range([height, 0])
    .domain([lo, hi || 1])
    .nice()

  const svg = d3
    .select(el)
    .attr('width', width + margin.left + margin.right)
    .attr('height', height + margin.top + margin.bottom)
    .append('g')
    .attr('transform', `translate(${margin.left},${margin.top})`)

  const tooltip = parent
    .append('div')
    .attr('data-slot', 'chart-tooltip')
    .attr('class', CHART_TOOLTIP_CLASS)
    .node()!
  const showTip = (event: MouseEvent, title: string, detail: string) => {
    setChartTooltipContent(tooltip, title, detail)
    moveChartTooltipToPointer(tooltip, event, parentElement)
  }

  // Hatch pattern for stale ranges (pattern, not colour, marks them).
  const defs = svg.append('defs')
  const pattern = defs
    .append('pattern')
    .attr('id', 'net-worth-stale-hatch')
    .attr('width', 6)
    .attr('height', 6)
    .attr('patternUnits', 'userSpaceOnUse')
    .attr('patternTransform', 'rotate(45)')
  pattern
    .append('line')
    .attr('x1', 0)
    .attr('y1', 0)
    .attr('x2', 0)
    .attr('y2', 6)
    .attr('stroke', textColor)
    .attr('stroke-width', 2)
    .attr('stroke-opacity', 0.35)

  // Grid
  svg
    .append('g')
    .attr('class', 'grid-y')
    .call(
      d3
        .axisLeft(y)
        .ticks(6)
        .tickSize(-width)
        .tickFormat(() => ''),
    )
    .selectAll('line')
    .style('stroke', gridColor)
    .style('stroke-dasharray', '3 3')
    .style('stroke-opacity', 0.5)
  svg.select('.grid-y .domain').remove()

  // Areas: assets above zero (solid), debts below zero (diagonal-free, lighter fill with outline)
  const area = (data: NetWorthDatum[], cls: string, color: string, opacity: number, dash?: string) => {
    const gen = d3
      .area<NetWorthDatum>()
      .x((d) => x(d.date))
      .y0(y(0))
      .y1((d) => y(d.value))
    svg
      .append('path')
      .datum(data)
      .attr('class', cls)
      .attr('fill', color)
      .attr('fill-opacity', opacity)
      .attr('d', gen)
    const edge = d3
      .line<NetWorthDatum>()
      .x((d) => x(d.date))
      .y((d) => y(d.value))
    svg
      .append('path')
      .datum(data)
      .attr('fill', 'none')
      .attr('stroke', color)
      .attr('stroke-width', 1)
      .attr('stroke-dasharray', dash ?? null)
      .attr('d', edge)
  }
  area(model.assetsArea, 'assets-area', assetsColor, 0.25)
  area(model.debtsArea, 'debts-area', debtsColor, 0.25, '4 2')

  // Zero line
  svg
    .append('line')
    .attr('class', 'zero-line')
    .attr('x1', 0)
    .attr('x2', width)
    .attr('y1', y(0))
    .attr('y2', y(0))
    .attr('stroke', textColor)
    .attr('stroke-opacity', 0.6)

  // Stale bands
  svg
    .selectAll('.stale-range')
    .data(model.staleRanges)
    .enter()
    .append('rect')
    .attr('class', 'stale-range')
    .attr('x', (r) => x(r.start))
    .attr('width', (r) => Math.max(4, Math.min(width, x(new Date(r.end.getTime() + DAY_MS))) - x(r.start)))
    .attr('y', 0)
    .attr('height', height)
    .attr('fill', 'url(#net-worth-stale-hatch)')
    .on('mousemove', (event: MouseEvent) => showTip(event, 'Some balances carried forward', ''))
    .on('mouseleave', () => hideChartTooltip(tooltip))

  // Net worth line on top
  svg
    .append('path')
    .datum(model.netWorthLine)
    .attr('class', 'net-worth-line')
    .attr('fill', 'none')
    .attr('stroke', lineColor)
    .attr('stroke-width', 2)
    .attr(
      'd',
      d3
        .line<NetWorthDatum>()
        .x((d) => x(d.date))
        .y((d) => y(d.value))
        .curve(d3.curveMonotoneX),
    )

  // New-account markers: dotted vertical lines, with a wider invisible hit target
  const markers = svg
    .selectAll('.new-account-marker')
    .data(model.newAccountMarkers)
    .enter()
    .append('g')
    .attr('class', 'new-account-marker')
  markers
    .append('line')
    .attr('x1', (m) => x(m.date))
    .attr('x2', (m) => x(m.date))
    .attr('y1', 0)
    .attr('y2', height)
    .attr('stroke', textColor)
    .attr('stroke-width', 1.5)
    .attr('stroke-dasharray', '1 3')
    .attr('stroke-linecap', 'round')
  markers
    .append('rect')
    .attr('x', (m) => x(m.date) - 4)
    .attr('width', 8)
    .attr('y', 0)
    .attr('height', height)
    .attr('fill', 'transparent')
    .on('mousemove', (event: MouseEvent) => showTip(event, 'New account linked', ''))
    .on('mouseleave', () => hideChartTooltip(tooltip))

  // Hover readout over the whole plot
  const bisect = d3.bisector<NetWorthDatum, Date>((d) => d.date).center
  const fmtDay = d3.utcFormat('%b %d, %Y')
  svg
    .append('rect')
    .attr('class', 'hover-capture')
    .attr('width', width)
    .attr('height', height)
    .attr('fill', 'transparent')
    .lower()
    .on('mousemove', (event: MouseEvent) => {
      const [px] = d3.pointer(event)
      const i = bisect(model.netWorthLine, x.invert(px))
      const nw = model.netWorthLine[i]
      const a = model.assetsArea[i]
      const dbt = model.debtsArea[i]
      if (!nw || !a || !dbt) return
      showTip(
        event,
        fmtDay(nw.date),
        `Net worth ${formatUsd(nw.value)} · Assets ${formatUsd(a.value)} · Debts ${formatUsd(-dbt.value)}`,
      )
    })
    .on('mouseleave', () => hideChartTooltip(tooltip))

  // Axes
  const xAxisG = svg
    .append('g')
    .attr('class', 'x-axis')
    .attr('transform', `translate(0,${height})`)
    .call(
      d3
        .axisBottom(x)
        .ticks(Math.min(model.netWorthLine.length, 8))
        .tickFormat((d) => d3.utcFormat('%b %d')(d as Date))
        .tickSizeOuter(0),
    )
  xAxisG.selectAll('text').style('fill', textColor).style('font-size', '12px')
  xAxisG.selectAll('line').style('stroke', gridColor)
  xAxisG.select('.domain').style('stroke', gridColor)

  const yAxisG = svg
    .append('g')
    .attr('class', 'y-axis')
    .call(
      d3
        .axisLeft(y)
        .ticks(6)
        .tickFormat((d) => formatUsdCompact(d as number))
        .tickSizeOuter(0),
    )
  yAxisG.selectAll('text').style('fill', textColor).style('font-size', '12px')
  yAxisG.selectAll('line').style('stroke', gridColor)
  yAxisG.select('.domain').style('stroke', 'none')
}
