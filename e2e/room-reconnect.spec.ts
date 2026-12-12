import { expect, test, type Page } from './fixtures'

async function lobby(page: Page, gameId = 'flip7') {
  await page.goto('/')
  await expect(page.getByTestId('play-with-friends')).toBeVisible()
  const response = await page.request.post('/api/rooms', { data: { gameId, seats: 2 } })
  const { code } = await response.json() as { code: string }
  await page.goto('/r/' + code + (gameId === 'flip7' ? '?rig=bust' : '?rig=kitten'))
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

async function switchTabs(page: Page) {
  await page.evaluate(`Object.defineProperty(document, 'hidden', { configurable: true, value: true })
    document.dispatchEvent(new Event('visibilitychange'))`)
  await page.waitForTimeout(3000)
  await page.evaluate(`delete document.hidden
    document.dispatchEvent(new Event('visibilitychange'))`)
}

test('returning to a healthy Kittens room keeps the table and selected card', async ({ page, browser }) => {
  await lobby(page, 'exploding-kittens')
  const guest = await browser.newPage()
  try {
    await guest.goto(page.url())
    await expect(guest.getByTestId('room-screen')).toHaveAttribute('data-you', 's1')
    await page.getByTestId('room-deal').click()
    const table = page.getByTestId('ek-table')
    const original = await table.elementHandle()
    const card = page.getByTestId('you-hand').getByRole('button').first()
    await card.click()
    await expect(card).toHaveAttribute('data-selected', 'true')
    const refreshed = page.waitForEvent('websocket').then((ws) => ws.waitForEvent('framereceived'))
    await switchTabs(page)
    await refreshed
    await expect(table).toHaveAttribute('data-busy', 'false')
    expect(await original.evaluate((el) => el.isConnected)).toBe(true)
    await expect(card).toHaveAttribute('data-selected', 'true')
    await card.click()
    await expect(card).toHaveAttribute('data-selected', 'false')
  } finally {
    await guest.close()
  }
})

test('a stalled return shows reconnecting and retries the room', async ({ page }) => {
  let connections = 0
  let stalled = true
  await page.routeWebSocket('**/api/rooms/*', (ws) => {
    if (++connections === 1 || !stalled) ws.connectToServer()
  })
  const code = await lobby(page)
  await switchTabs(page)
  await expect(page.getByTestId('room-screen')).toHaveAttribute('data-state', 'reconnecting')
  stalled = false
  await expect(page.getByTestId('room-code')).toHaveText(code, { timeout: 8000 })
  await expect(page.getByTestId('room-deal')).toBeEnabled()
})
