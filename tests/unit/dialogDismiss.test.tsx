import { fireEvent, render, screen } from '@solidjs/testing-library'
import { createSignal } from 'solid-js'
import { describe, expect, it, vi } from 'vitest'
import { Dialog, DialogContent, DialogTitle } from '@components/ui/dialog'

// Dismissal comes from Kobalte's DismissableLayer. Kobalte 2.0.0-alpha.5 never
// registered the dialog as a layer under Solid 2, so these regressed once;
// 2.0.0 fixed it upstream.

function renderDialog() {
  const onOpenChange = vi.fn()
  const [open, setOpen] = createSignal(true)
  render(() => (
    <Dialog
      open={open()}
      onOpenChange={(next) => {
        onOpenChange(next)
        setOpen(next)
      }}
    >
      <DialogContent data-testid="dialog">
        <DialogTitle>Title</DialogTitle>
        <input data-testid="plain-input" />
      </DialogContent>
    </Dialog>
  ))
  return onOpenChange
}

const overlay = () => document.querySelector<HTMLElement>('[data-slot="dialog-overlay"]')!

describe('dialog dismissal', () => {
  it('closes on Escape', () => {
    const onOpenChange = renderDialog()
    fireEvent.keyDown(screen.getByTestId('plain-input'), { key: 'Escape' })
    expect(onOpenChange).toHaveBeenCalledWith(false)
  })

  it('ignores other keys', () => {
    const onOpenChange = renderDialog()
    fireEvent.keyDown(screen.getByTestId('plain-input'), { key: 'Enter' })
    expect(onOpenChange).not.toHaveBeenCalled()
  })

  it('closes on a pointer-down outside, not inside the content', async () => {
    const onOpenChange = renderDialog()
    // Kobalte's outside-interaction listeners attach on a zero-delay timeout.
    await new Promise((resolve) => setTimeout(resolve, 0))
    fireEvent.pointerDown(screen.getByTestId('plain-input'))
    expect(onOpenChange).not.toHaveBeenCalled()
    fireEvent.pointerDown(overlay())
    expect(onOpenChange).toHaveBeenCalledWith(false)
  })
})
