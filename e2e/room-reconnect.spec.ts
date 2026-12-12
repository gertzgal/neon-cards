import { expect, test, type Page } from './fixtures'

async function lobby(page: Page) {
  await page.goto('/')
  await expect(page.getByTestId('play-with-friends')).toBeVisible()
  const response = await page.request.post('/api/rooms', { data: { gameId: 'flip7', seats: 2 } })
  const { code } = await response.json() as { code: string }
  await page.goto('/r/' + code + '?rig=bust')
  await expect(page.getByTestId('room-deal')).toBeEnabled()
  return code
}

test('a host recovers after more than five failed handshakes without pressing Retry', async ({ page }) => {
  let attempts = 0
  let drop: (() => Promise<void>) | undefined
  await page.routeWebSocket('**/api/rooms/*', (ws) => {
    attempts++
    if (attempts > 1 && attempts < 7) return ws.close({ code: 1011 })
    drop = () => ws.close({ code: 1011 })
    ws.connectToServer()
  })
  const code = await lobby(page)
  await drop?.()
  await expect(page.getByTestId('room-offline')).toBeVisible({ timeout: 12_000 })
  await expect(page.getByTestId('room-deal')).toBeEnabled({ timeout: 10_000 })
  await expect(page.getByTestId('room-code')).toHaveText(code)
  expect(attempts).toBe(7)
})

test('network return restores the lobby and live host while a guest keeps playing', async ({ page, browser }) => {
  const code = await lobby(page)
  const guest = await browser.newPage()
  try {
    await page.context().setOffline(true)
    await expect(page.getByTestId('room-offline')).toBeVisible()
    await guest.goto(page.url())
    await expect(guest.getByTestId('room-screen')).toHaveAttribute('data-you', 's1')
    await page.context().setOffline(false)
    await expect(page.getByText('2 of 2 seated', { exact: false })).toBeVisible()
    await page.getByTestId('room-deal').click()
    await page.getByTestId('action-hit').click()
    await expect(guest.getByTestId('action-stay')).toBeEnabled()
    await page.context().setOffline(true)
    await expect(page.getByTestId('room-offline')).toBeVisible()
    await guest.getByTestId('action-stay').click()
    await expect(guest.getByTestId('room-waiting')).toBeVisible()
    await page.context().setOffline(false)
    await expect(page.getByTestId('room-code')).toHaveText(code)
    await expect(page.getByTestId('room-screen')).toHaveAttribute('data-you', 's0')
    await expect(page.getByTestId('action-next')).toBeEnabled()
  } finally {
    await guest.close()
  }
})

test('a visible tab rejoins without an online event and respects a closed room', async ({ page, browser }) => {
  const code = await lobby(page)
  const guest = await browser.newPage()
  try {
    await guest.goto(page.url())
    await expect(guest.getByTestId('room-code')).toHaveText(code)
    await page.evaluate("window.dispatchEvent(new Event('offline'))")
    await expect(page.getByTestId('room-offline')).toBeVisible()
    await page.evaluate("document.dispatchEvent(new Event('visibilitychange'))")
    await expect(page.getByTestId('room-deal')).toBeEnabled()
    await page.getByTestId('room-leave').click()
    await page.getByTestId('room-end-confirm').click()
    await expect(guest.getByTestId('room-closed')).toBeVisible()
    await guest.evaluate("document.dispatchEvent(new Event('visibilitychange'))")
    await expect(guest.getByTestId('room-closed')).toBeVisible()
  } finally {
    await guest.close()
  }
})
