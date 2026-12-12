import { useEffect, useRef, type ReactNode } from 'react'
import { createPortal } from 'react-dom'

export function Sheet({
  testId,
  title,
  onClose,
  cover = 'modal',
  contain = false,
  children,
}: {
  testId: string
  title: string
  onClose?: () => void
  /** `modal` dims the whole screen. `table` leaves the top bar bright and clickable. */
  cover?: 'modal' | 'table'
  /**
   * Keeps the keyboard inside the sheet: focus starts on `[data-autofocus]`, Tab stays in the sheet,
   * the app behind is inert, and focus returns to where it was on close. For a sheet that asks a question.
   */
  contain?: boolean
  children: ReactNode
}) {
  const sheet = useRef<HTMLElement>(null)
  useEffect(() => {
    if (!contain) return
    const app = document.getElementById('root')
    const before = document.activeElement
    app?.setAttribute('inert', '')
    const stops = () => [...(sheet.current?.querySelectorAll<HTMLElement>('button:not(:disabled), [href], input, select') ?? [])]
    ;(sheet.current?.querySelector<HTMLElement>('[data-autofocus]') ?? stops()[0])?.focus()
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Tab') return
      const items = stops()
      const first = items[0]
      const last = items[items.length - 1]
      if (!first || !last) return
      const active = document.activeElement
      const outside = !sheet.current?.contains(active)
      if (event.shiftKey ? outside || active === first : outside || active === last) {
        event.preventDefault()
        ;(event.shiftKey ? last : first).focus()
      }
    }
    window.addEventListener('keydown', onKey, true)
    return () => {
      window.removeEventListener('keydown', onKey, true)
      app?.removeAttribute('inert')
      if (before instanceof HTMLElement) before.focus()
    }
  }, [contain])

  useEffect(() => {
    if (!onClose) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.repeat) return
      event.preventDefault()
      event.stopImmediatePropagation()
      onClose()
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [onClose])

  // Portaled so a table's transformed ancestors (screen shake) can't capture position: fixed.
  return createPortal(
    <div className="sheet-backdrop" data-cover={cover} onClick={cover === 'modal' ? onClose : undefined}>
      <section
        ref={sheet}
        className="sheet"
        role="dialog"
        aria-modal={cover === 'modal'}
        aria-label={title}
        data-testid={testId}
        onClick={(event) => event.stopPropagation()}
      >
        <header className="sheet-head">
          <h2>{title}</h2>
          {onClose && (
            <button type="button" className="sheet-close" data-testid={`${testId}-close`} aria-label="Close" onClick={onClose}>
              ×
            </button>
          )}
        </header>
        {children}
      </section>
    </div>,
    document.body,
  )
}
