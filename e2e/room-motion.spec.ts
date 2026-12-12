import { expect, test, type Page } from './fixtures'

async function deal(host: Page, guest: Page, gameId: string, rig: string) {
  await host.goto('/')
  await expect(host.getByTestId('play-with-friends')).toBeVisible()
  const response = await host.request.post('/api/rooms', { data: { gameId, seats: 2 } })
  const { code } = await response.json() as { code: string }
  await host.goto('/r/' + code + '?rig=' + encodeURIComponent(rig))
  await expect(host.getByTestId('room-deal')).toBeEnabled()
  await guest.goto('/r/' + code)
  await expect(guest.getByTestId('room-screen')).toHaveAttribute('data-you', 's1')
  await host.getByTestId('room-deal').click()
}

// Record what a real click saw, even if the server replies before Playwright returns.
async function actDuringPlayback(page: Page, action: string) {
  const button = page.getByTestId('action-' + action)
  await button.evaluate((element) => {
    const el = element as unknown as {
      addEventListener(name: string, listener: () => void): void
      closest(selector: string): unknown
      setAttribute(key: string, value: string): void
    }
    el.addEventListener('click', () => el.setAttribute('data-during', String(!!el.closest('[data-animating="true"]'))))
  })
  const handle = await button.elementHandle()
  await button.click()
  expect(await handle.getAttribute('data-during')).toBe('true')
}

test('the next player can hit before the previous card lands', async ({ page, browser }) => {
  const guest = await browser.newPage()
  try {
    await deal(page, guest, 'flip7', 's0=2,3;s1=4,5')
    for (const player of [page, guest]) await expect(player.getByTestId('flip7-table')).toHaveAttribute('data-busy', 'false')
    await page.getByTestId('action-hit').click()
    await actDuringPlayback(guest, 'hit')
    await expect(page.getByTestId('action-stay')).toBeEnabled()
    for (const player of [page, guest]) {
      await expect(player.getByTestId('flip7-table')).toHaveAttribute('data-busy', 'false')
      await expect(player.getByTestId('you-hand')).toHaveAttribute('data-count', '2')
    }
  } finally {
    await guest.close()
  }
})

test('both players see a bust and the guest can stay during it', async ({ page, browser }) => {
  const guest = await browser.newPage()
  try {
    await deal(page, guest, 'flip7', 'bust')
    for (const player of [page, guest]) await expect(player.getByTestId('flip7-table')).toHaveAttribute('data-busy', 'false')
    await page.getByTestId('action-hit').click()
    await Promise.all([page, guest].map(async (player) => {
      await expect(player.getByTestId('flip7-table')).toHaveAttribute('data-animating', 'true')
      await expect(player.getByTestId('number-pop').filter({ hasText: 'BUST' })).toBeVisible()
    }))
    await actDuringPlayback(guest, 'stay')
    await expect(guest.getByTestId('room-waiting')).toBeVisible()
    for (const player of [page, guest]) {
      await expect(player.getByTestId('flip7-table')).toHaveAttribute('data-busy', 'false')
      await expect(player.getByTestId('seat-s0')).toHaveAttribute('data-status', 'busted')
    }
  } finally {
    await guest.close()
  }
})

test('Nope and counter Pass work while cards fly', async ({ page, browser }) => {
  const guest = await browser.newPage()
  try {
    await deal(page, guest, 'exploding-kittens', 'nope')
    await page.getByTestId('action-card-attack').click()
    await page.getByTestId('play-card').click()
    await expect(guest.getByTestId('room-clock')).toContainText('Nope?')
    await actDuringPlayback(guest, 'nope')
    await actDuringPlayback(page, 'pass')
    await expect(page.getByTestId('action-draw')).toBeEnabled()
    await expect(page.getByTestId('discard')).toHaveAttribute('data-count', '2')
  } finally {
    await guest.close()
  }
})
