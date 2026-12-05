import { afterEach, describe, expect, it } from 'vitest'
import type { NetWorthPoint } from '@types'
import { createNetWorthChart } from '@charts/createNetWorthChart'
import { buildNetWorthChartModel } from '@charts/netWorthChartModel'

/** An <svg> inside a parent that reports a usable width (jsdom lays nothing out). */
function mountSvg(width = 600): SVGSVGElement {
  const parent = document.createElement('div')
  parent.getBoundingClientRect = () => ({ width, height: 300, top: 0, left: 0 }) as DOMRect
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
  parent.appendChild(svg)
  document.body.appendChild(parent)
  return svg
}

const pt = (date: string, over: Partial<NetWorthPoint> = {}): NetWorthPoint => ({
  date,
  assets: 1000,
  liabilities: 400,
  netWorth: 600,
  staleAccountIds: [],
  newAccountIds: [],
  ...over,
})

const points = [
  pt('2026-03-01'),
  pt('2026-03-02', { staleAccountIds: [1] }),
  pt('2026-03-03', { staleAccountIds: [1] }),
  pt('2026-03-04', { newAccountIds: [2, 3] }),
  pt('2026-03-05', { assets: 900, liabilities: 1500, netWorth: -600 }),
]

const tooltipOf = (svg: SVGSVGElement) =>
  svg.parentElement!.querySelector<HTMLElement>('[data-slot="chart-tooltip"]')

afterEach(() => {
  document.body.innerHTML = ''
})

describe('createNetWorthChart', () => {
  it('draws the line, both areas, the zero line and both axes', () => {
    const svg = mountSvg()
    createNetWorthChart(svg, buildNetWorthChartModel(points))
    expect(svg.querySelectorAll('path.net-worth-line')).toHaveLength(1)
    expect(svg.querySelectorAll('path.assets-area')).toHaveLength(1)
    expect(svg.querySelectorAll('path.debts-area')).toHaveLength(1)
    expect(svg.querySelectorAll('line.zero-line')).toHaveLength(1)
    expect(svg.querySelector('g.x-axis')).not.toBeNull()
    expect(svg.querySelector('g.y-axis')).not.toBeNull()
    expect(svg.getAttribute('width')).toBe('600')
  })

  it('draws one hatched band per stale range and one marker per new-account day', () => {
    const svg = mountSvg()
    createNetWorthChart(svg, buildNetWorthChartModel(points))
    const bands = svg.querySelectorAll('rect.stale-range')
    expect(bands).toHaveLength(1)
    expect(bands[0]!.getAttribute('fill')).toBe('url(#net-worth-stale-hatch)')
    expect(svg.querySelector('pattern#net-worth-stale-hatch')).not.toBeNull()
    expect(svg.querySelectorAll('g.new-account-marker')).toHaveLength(1)
  })

  it('draws nothing for an empty series', () => {
    const svg = mountSvg()
    createNetWorthChart(svg, buildNetWorthChartModel([]))
    expect(svg.childElementCount).toBe(0)
    expect(tooltipOf(svg)).toBeNull()
  })

  it('draws nothing when the parent has no usable width', () => {
    const svg = mountSvg(40)
    createNetWorthChart(svg, buildNetWorthChartModel(points))
    expect(svg.childElementCount).toBe(0)
  })

  it('draws nothing for a detached svg', () => {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
    expect(() => createNetWorthChart(svg, buildNetWorthChartModel(points))).not.toThrow()
    expect(svg.childElementCount).toBe(0)
  })

  it('redraws in place rather than stacking a second chart and tooltip', () => {
    const svg = mountSvg()
    createNetWorthChart(svg, buildNetWorthChartModel(points))
    createNetWorthChart(svg, buildNetWorthChartModel(points))
    expect(svg.querySelectorAll('path.net-worth-line')).toHaveLength(1)
    expect(svg.parentElement!.querySelectorAll('[data-slot="chart-tooltip"]')).toHaveLength(1)
  })

  it('shows the readout for the hovered date and hides it on leave', () => {
    const svg = mountSvg()
    createNetWorthChart(svg, buildNetWorthChartModel(points))
    const capture = svg.querySelector('rect.hover-capture')!
    const tooltip = tooltipOf(svg)!

    // jsdom has no layout, so d3.pointer reads clientX as the plot x; 0 is the first date.
    capture.dispatchEvent(new MouseEvent('mousemove', { clientX: 0, clientY: 10, bubbles: true }))
    expect(tooltip.textContent).toContain('Mar 01, 2026')
    expect(tooltip.textContent).toContain('Net worth $600.00')

    capture.dispatchEvent(new MouseEvent('mouseleave'))
    expect(tooltip.style.opacity).toBe('0')
  })
})
