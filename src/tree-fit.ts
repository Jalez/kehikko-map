/** The row sizes are intrinsic in every layout. Never measure the scrollable
 * content to decide how much room the host has given the module. */
function measure(item: HTMLElement): Extent {
  const row = item.firstElementChild as HTMLElement
  const children: Extent[] = Array.from(item.querySelectorAll<HTMLElement>(':scope > ul > li'), measure)
  const { width, height } = row.getBoundingClientRect()
  if (!children.length) return { across: width, high: height, wide: width, down: height }
  // Each branch has two 16px stems, and 6px breathing room on either side.
  return {
    across: width + 32 + Math.max(...children.map(c => c.across)),
    high: Math.max(height, children.reduce((n, c) => n + c.high + 12, 0)),
    wide: Math.max(width, children.reduce((n, c) => n + c.wide + 12, 0)),
    down: height + 32 + Math.max(...children.map(c => c.down)),
  }
}

interface Extent { across: number; high: number; wide: number; down: number }

export function fitTree(box: HTMLElement) {
  const root = box.querySelector<HTMLElement>('li')!
  const { across, high, wide, down } = measure(root)
  const w = box.clientWidth - 16
  const h = box.clientHeight - 16
  const sideways = across <= w && high <= h
  const upright = wide <= w && down <= h
  const layout = w < 360 ? 'outline'
    : sideways && (!upright || w > h * 1.5) ? 'across'
    : upright ? 'down' : 'outline'
  if (box.dataset.layout !== layout) {
    box.dataset.layout = layout
    box.scrollTo(0, 0)
  }
  if (box.contains(document.activeElement)) {
    document.activeElement?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  }
}
