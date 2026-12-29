import type { KeyboardEvent as ReactKeyboardEvent } from 'react'

const keyboardControlledSelector = 'input, textarea, select, [contenteditable="true"], [role="combobox"], [role="listbox"], [role="radio"], [role="tab"], [role="slider"]'

export function handleTableArrowKey(event: ReactKeyboardEvent<HTMLElement>) {
  if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(event.key)) return

  const target = event.target
  if (!(target instanceof HTMLElement) || target.closest(keyboardControlledSelector)) return

  const table = target.closest('table') ?? event.currentTarget.querySelector('table')
  if (!table) return

  const horizontal = event.key === 'ArrowLeft' || event.key === 'ArrowRight'
  const direction = event.key === 'ArrowRight' || event.key === 'ArrowDown' ? 1 : -1
  let scroller = table.parentElement
  while (scroller && scroller !== document.body) {
    const style = window.getComputedStyle(scroller)
    const overflow = horizontal ? style.overflowX : style.overflowY
    const scrollSize = horizontal ? scroller.scrollWidth : scroller.scrollHeight
    const clientSize = horizontal ? scroller.clientWidth : scroller.clientHeight
    const position = horizontal ? scroller.scrollLeft : scroller.scrollTop
    const maxPosition = scrollSize - clientSize
    const canMove = direction > 0 ? position < maxPosition - 1 : position > 0
    if (scrollSize > clientSize + 1 && ['auto', 'scroll', 'overlay'].includes(overflow) && canMove) break
    scroller = scroller.parentElement
  }
  if ((!scroller || scroller === document.body) && !horizontal) {
    const pageScroller = document.scrollingElement
    if (pageScroller && pageScroller.scrollHeight > pageScroller.clientHeight + 1) scroller = pageScroller as HTMLElement
  }

  if (!scroller || scroller === document.body) {
    event.preventDefault()
    return
  }

  const clientSize = horizontal ? scroller.clientWidth : scroller.clientHeight
  const distance = direction * Math.max(120, Math.min(560, clientSize * 0.7))

  event.preventDefault()
  event.stopPropagation()
  scroller.scrollBy({ left: horizontal ? distance : 0, top: horizontal ? 0 : distance, behavior: 'smooth' })
}
