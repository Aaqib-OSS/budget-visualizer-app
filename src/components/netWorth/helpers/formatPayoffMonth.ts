const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

/**
 * `'2038-09-05'` → `'Sep 2038'`, by slicing the string: going through `Date` would read the
 * date as UTC midnight and show the month before for the 1st anywhere west of UTC.
 * Returns null for anything that isn't `YYYY-MM-…`.
 */
export function formatPayoffMonth(isoDate: string): string | null {
  const month = MONTHS[Number(isoDate.slice(5, 7)) - 1]
  const year = isoDate.slice(0, 4)
  return month && /^\d{4}$/.test(year) ? `${month} ${year}` : null
}
