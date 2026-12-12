import { expect, test, type Page } from './fixtures'

test.use({ guideSeen: false })

async function openKitten(page: Page, seats: number) {
  await page.goto('/')
  await expect(page.getByTestId('play-with-friends')).toBeVisible()
  const response = await page.request.post('/api/rooms', { data: { gameId: 'exploding-kittens', seats } })
  const { code } = await response.json() as { code: string }
  await page.goto('/r/' + code + '?rig=kitten')
  await page.getByTestId('room-deal').click()
  await expect(page.getByTestId('room-clock')).toContainText(/You/i)
  await expect(page.getByTestId('guide-close')).toHaveCount(0)
}

async function checkTargets(page: Page, selector: string) {
  await expect.poll(() => page.locator(selector).evaluateAll((elements) => {
    type Target = {
      getBoundingClientRect(): { x: number; y: number; width: number; height: number; bottom: number; right: number }
      contains(el: unknown): boolean
      getAttribute(key: string): string | null
    }
    const g = globalThis as unknown as { innerHeight: number; innerWidth: number; document: { elementFromPoint(x: number, y: number): unknown } }
    const targets = elements as unknown as Target[]
    if (!targets.length) return ['no targets']
    return targets.flatMap((el, i) => {
      const box = el.getBoundingClientRect()
      const covered = !el.contains(g.document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2))
      const overlap = targets.slice(i + 1).some((other) => {
        const b = other.getBoundingClientRect()
        return Math.min(b.bottom, box.bottom) - Math.max(b.y, box.y) > 1 && Math.min(b.right, box.right) - Math.max(b.x, box.x) > 1
      })
      return covered || overlap || box.width < 32 || box.height < 32 || box.x < 0 || box.y < 0 || box.bottom > g.innerHeight || box.right > g.innerWidth
        ? [el.getAttribute('data-testid')] : []
    })
  })).toEqual([])
}

test('Kittens fits all eight cards, Draw and every placement on the actual room table', async ({ page }, info) => {
  const sizes = info.project.name === 'phone' ? [[360, 640], [390, 844]] as const : [[1280, 800], [1440, 900]] as const
  for (const seats of [2, 4]) {
    await openKitten(page, seats)
    const cards = '[data-testid="you-hand"] button'
    await expect(page.locator(cards)).toHaveCount(8)
    for (const [width, height] of sizes) {
      await page.setViewportSize({ width, height })
      await checkTargets(page, cards + ', [data-testid="action-draw"]')
    }
    await page.getByTestId('action-draw').click()
    await expect(page.getByTestId('insert-0')).toBeVisible()
    for (const [width, height] of sizes) {
      await page.setViewportSize({ width, height })
      await checkTargets(page, cards + ', [data-testid="inserts"] button')
    }
    await page.getByRole('button', { name: 'Bottom', exact: true }).click()
    await expect(page.getByTestId('inserts')).toHaveCount(0)
  }
})

test('a watcher joining, reserving and leaving preserves the selected card', async ({ page, browser }) => {
  await openKitten(page, 4)
  const selected = page.locator('[data-testid="you-hand"] button').first()
  await selected.click()
  const watcher = await browser.newPage()
  try {
    await watcher.goto(page.url().replace(/\?.*$/, ''))
    await watcher.getByTestId('sit-s1').click()
    await expect(watcher.getByText(/Reserved/)).toBeVisible()
    await expect(page.getByTestId('spectator-count')).toHaveText('1')
    await expect(selected).toHaveAttribute('data-selected', 'true')
    await watcher.getByTestId('room-leave').click()
    await expect(page.getByTestId('spectator-count')).toHaveText('0')
    await expect(selected).toHaveAttribute('data-selected', 'true')
  } finally {
    await watcher.close()
  }
})

test('Kittens honours the host settings, handles creation failure and shows full rooms', async ({ page, browser }) => {
  await page.goto('/games/exploding-kittens')
  await page.getByTestId('pregame-opponents').getByText('1', { exact: true }).click()
  await page.getByTestId('pregame-difficulty').getByText('Hard').click()
  let attempts = 0
  await page.route('**/api/rooms', async (route) => {
    if (++attempts === 1) return route.fulfill({ status: 503, json: { error: 'Please retry' } })
    await route.continue()
  })
  await page.getByTestId('pregame-friends').click()
  await expect(page.getByRole('alert')).toHaveText('Please retry')
  await page.getByTestId('pregame-friends').dblclick()
  await expect(page.getByTestId('room-seats')).toBeVisible()
  expect(attempts).toBe(2)
  await expect(page.getByTestId('room-difficulty')).toHaveValue('hard')
  await expect(page.getByTestId('room-seats').locator('li')).toHaveCount(1)
  await page.getByTestId('room-turnMs').selectOption('60000')
  await expect(page.getByTestId('room-turnMs')).toHaveValue('60000')
  await page.reload()
  await expect(page.getByTestId('room-turnMs')).toHaveValue('60000')
  const guest = await browser.newPage()
  const third = await browser.newPage()
  try {
    await guest.goto(page.url())
    await expect(guest.getByText(/2 of 2 seated/)).toBeVisible()
    await expect(guest.getByTestId('room-deal')).toHaveCount(0)
    await expect(guest.getByRole('combobox')).toHaveCount(0)
    await third.goto(page.url())
    await expect(third.getByTestId('room-full')).toBeVisible()
    await page.getByTestId('room-deal').click()
    await expect(page.getByTestId('room-clock')).toContainText(/(60|59|58)s/)
    await expect(page.locator('.nc-seat[data-kind="cpu"]')).toHaveCount(0)
    await third.getByTestId('room-retry').click()
    await expect(third.getByText('Watching', { exact: true })).toBeVisible()
    await expect(third.getByTestId('you-hand')).toHaveCount(0)
  } finally {
    await guest.close()
    await third.close()
  }
})

test('retries two failed handshakes and restores a usable host seat', async ({ page }) => {
  let count = 0
  let drop: (() => Promise<void>) | undefined
  await page.routeWebSocket('**/api/rooms/*', (ws) => {
    count++
    if (count === 2 || count === 3) return ws.close({ code: 1011 })
    drop = () => ws.close({ code: 1011 })
    ws.connectToServer()
  })
  await page.goto('/?rig=win')
  await page.getByTestId('play-with-friends').click()
  await page.getByTestId('friends-flip7').click()
  await page.getByTestId('room-deal').click()
  await expect(page.getByTestId('action-hit')).toBeEnabled()
  await drop?.()
  await expect(page.getByTestId('room-screen')).toHaveAttribute('data-state', 'reconnecting')
  await expect(page.getByTestId('flip7-table')).toHaveCount(0)
  await expect(page.getByTestId('action-hit')).toBeEnabled({ timeout: 12000 })
  expect(count).toBe(4)
  await page.getByTestId('action-hit').click()
  await expect(page.getByTestId('you-hand')).toHaveAttribute('data-count', '2')
})

test('the opening Flip 7 decision fits above the fold on a short phone', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 640 })
  await page.goto('/?rig=win')
  await page.getByTestId('play-with-friends').click()
  await page.getByTestId('friends-flip7').click()
  await page.getByTestId('room-deal').click()
  await expect(page.getByTestId('action-hit')).toBeEnabled()
  await checkTargets(page, '[data-testid="action-hit"], [data-testid="action-stay"]')
})
