import { runDurableObjectAlarm, runInDurableObject } from 'cloudflare:test'
import { env } from 'cloudflare:workers'
import { describe, expect, it, vi } from 'vitest'
import { client, json, testApp } from './client'

interface Card {
  face: { title: string }
}

interface Usage {
  saves: number
  setAlarms: number
  deleteAlarms: number
  rowDeletes: number
  requests: number
  actionRecords: number
  commandMs: number
  alarmMs: number
  readMs: number
  handlerMs: number
}

interface Created {
  code: string
  frame: RoomFrame
}

interface RoomFrame {
  matchId?: string
  commandId?: string
  type: string
  host?: boolean
  you?: string | null
  seats?: { id: string; name: string }[]
  eyes?: number
  canOpen?: boolean
  canAct?: boolean
  snap?: boolean
  seq?: number
  deadline?: number | null
  reason?: string
  view?: { me?: string; pending?: { kind?: string; seat?: string } | null; stage?: string }
}

const matches = new WeakMap<WebSocket, string>()

function nextFrame(ws: WebSocket): Promise<RoomFrame> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('timed out waiting for a room frame')), 3000)
    ws.addEventListener(
      'message',
      (event) => {
        clearTimeout(timer)
        const frame = JSON.parse(String(event.data)) as RoomFrame
        if (frame.matchId) matches.set(ws, frame.matchId)
        resolve(frame)
      },
      { once: true },
    )
  })
}

async function connect(cookie: string, code: string): Promise<WebSocket> {
  const res = await testApp.fetch(new Request(`http://neon.test/api/rooms/${code}`, { headers: { Upgrade: 'websocket', cookie } }), env)
  expect(res.status).toBe(101)
  const ws = res.webSocket
  if (!ws) throw new Error('upgrade did not return a socket')
  ws.accept()
  return ws
}

async function dealtHost(): Promise<{ cookie: string; code: string; socket: WebSocket; seq: number }> {
  const host = client()
  const created = await host.post('/api/rooms', { gameId: 'flip7' })
  const body = await json<Created>(created)
  const socket = await connect(`nc_player=${host.playerId()}`, body.code)
  await nextFrame(socket)
  const set = nextFrame(socket)
  socket.send(JSON.stringify({ matchId: matches.get(socket), type: 'settings', commandId: 'set1', config: { rig: 'bust', difficulty: 'easy' } }))
  await set
  const dealt = nextFrame(socket)
  socket.send(JSON.stringify({ matchId: matches.get(socket), type: 'deal', commandId: 'd1' }))
  const frame = await dealt
  return { cookie: `nc_player=${host.playerId()}`, code: body.code, socket, seq: frame.seq ?? 0 }
}

function stubFor(code: string) {
  return env.ROOMS.get(env.ROOMS.idFromName(code))
}

function usageOf(code: string): Promise<Usage> {
  return runInDurableObject(stubFor(code), (instance: unknown) => (instance as { usage(): Usage }).usage())
}

async function rewriteDeadlines(code: string, deadlines: { turn: boolean; grace: boolean }): Promise<void> {
  await runInDurableObject(stubFor(code), (_instance: unknown, state) => {
    const rows = state.storage.sql.exec<{ body: string }>('SELECT body FROM room WHERE id = 1').toArray()
    const body = rows[0]?.body
    if (!body) throw new Error('missing room')
    const room = JSON.parse(body) as { deadlines: { turn: { seatId: string; dueAt: number } | null; hostGrace: { dueAt: number } | null } }
    if (deadlines.turn && room.deadlines.turn) room.deadlines.turn.dueAt = 1
    if (deadlines.grace) room.deadlines.hostGrace = { dueAt: 1 }
    state.storage.sql.exec('INSERT OR REPLACE INTO room (id, body) VALUES (1, ?)', JSON.stringify(room))
  })
}

describe('room lobby', () => {
  it('seats two players, deals a rigged hand, and retries a command without dealing twice', async () => {
    const host = client()
    const created = await host.post('/api/rooms', { gameId: 'flip7' })
    expect(created.status).toBe(201)
    const body = await json<Created>(created)
    expect(body.code).toMatch(/^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{4}$/)
    expect(body.frame).toMatchObject({ type: 'lobby', host: true, you: 's0', eyes: 0, canOpen: true })

    const hostSocket = await connect(`nc_player=${host.playerId()}`, body.code)
    const hostFrame = await nextFrame(hostSocket)
    expect(hostFrame.seats?.map((seat) => seat.id)).toEqual(['s0'])

    const guest = client()
    await guest.post('/api/sessions', { gameId: 'blackjack', config: {} })
    const guestJoined = nextFrame(hostSocket)
    const guestSocket = await connect(`nc_player=${guest.playerId()}`, body.code)
    const guestFrame = await nextFrame(guestSocket)
    expect(guestFrame).toMatchObject({ type: 'lobby', host: false, you: 's1', canOpen: false, eyes: 0 })
    expect((await guestJoined).seats?.map((seat) => seat.id)).toEqual(['s0', 's1'])

    const hostSet = nextFrame(hostSocket)
    const guestSet = nextFrame(guestSocket)
    hostSocket.send(JSON.stringify({ matchId: matches.get(hostSocket), type: 'settings', commandId: 'set1', config: { rig: 'bust', difficulty: 'easy' } }))
    expect(await hostSet).toMatchObject({ type: 'lobby', canOpen: true })
    expect(await guestSet).toMatchObject({ type: 'lobby', host: false })

    const hostDeal = nextFrame(hostSocket)
    const guestDeal = nextFrame(guestSocket)
    hostSocket.send(JSON.stringify({ matchId: matches.get(hostSocket), type: 'deal', commandId: 'd1' }))
    const hostLive = await hostDeal
    const guestLive = await guestDeal
    expect(hostLive).toMatchObject({ type: 'live', you: 's0', canAct: true, canOpen: false, snap: false, host: true })
    expect(guestLive).toMatchObject({ type: 'live', you: 's1', canAct: false, canOpen: false, host: false })
    expect(hostLive.view).toMatchObject({ me: 's0', pending: { kind: 'hitOrStay', seat: 's0' } })
    expect(guestLive.view).toMatchObject({ me: 's1' })
    expect(JSON.stringify(hostLive)).not.toContain('"draw":[')
    expect(JSON.stringify(guestLive)).not.toContain('"rng"')
    const dealtSeq = hostLive.seq ?? 0
    expect(dealtSeq).toBeGreaterThan(0)
    expect(hostLive.deadline).toBeGreaterThan(Date.now())
    expect(guestLive.seq).toBe(dealtSeq)

    const replay = nextFrame(hostSocket)
    hostSocket.send(JSON.stringify({ matchId: matches.get(hostSocket), type: 'deal', commandId: 'd1' }))
    expect((await replay).seq).toBe(dealtSeq)

    const guestDealRejected = nextFrame(guestSocket)
    guestSocket.send(JSON.stringify({ matchId: matches.get(guestSocket), type: 'deal', commandId: 'guest-deal' }))
    expect(await guestDealRejected).toMatchObject({ type: 'rejected', reason: 'not-host' })

    const early = nextFrame(guestSocket)
    guestSocket.send(JSON.stringify({ matchId: matches.get(guestSocket), type: 'act', commandId: 'early', seq: dealtSeq, action: { type: 'hit' } }))
    expect(await early).toMatchObject({ type: 'rejected', reason: 'not-your-turn' })

    const hostAct = nextFrame(hostSocket)
    const guestAct = nextFrame(guestSocket)
    hostSocket.send(JSON.stringify({ matchId: matches.get(hostSocket), type: 'act', commandId: 'a1', seq: dealtSeq, action: { type: 'hit' } }))
    const acted = await hostAct
    const guestSaw = await guestAct
    expect(acted.seq).toBeGreaterThan(dealtSeq)
    expect(guestSaw.seq).toBe(acted.seq)
    expect(guestSaw.view).toMatchObject({ me: 's1' })

    const actReplay = nextFrame(hostSocket)
    hostSocket.send(JSON.stringify({ matchId: matches.get(hostSocket), type: 'act', commandId: 'a1', seq: dealtSeq, action: { type: 'hit' } }))
    expect((await actReplay).seq).toBe(acted.seq)

    const ahead = nextFrame(guestSocket)
    guestSocket.send(JSON.stringify({ matchId: matches.get(guestSocket), type: 'act', commandId: 'a2', seq: (acted.seq ?? 0) + 5, action: { type: 'stay' } }))
    expect(await ahead).toMatchObject({ type: 'rejected', reason: 'seq' })

    const hostSawStay = nextFrame(hostSocket)
    const guestStay = nextFrame(guestSocket)
    guestSocket.send(JSON.stringify({ matchId: matches.get(guestSocket), type: 'act', commandId: 'a2', seq: acted.seq, action: { type: 'stay' } }))
    expect((await guestStay).type).toBe('live')
    expect((await hostSawStay).seq).toBe((await guestStay).seq)

    const fresh = nextFrame(hostSocket)
    hostSocket.send(JSON.stringify({ matchId: matches.get(hostSocket), type: 'act', commandId: 'retry', seq: dealtSeq, action: { type: 'hit' } }))
    expect(await fresh).toMatchObject({ seq: (await guestStay).seq, commandId: 'retry', snap: true, view: { me: 's0' } })

    const hostSawDrop = nextFrame(hostSocket)
    guestSocket.close()
    expect((await hostSawDrop).type).toBe('live')
    const hostSawJoin = nextFrame(hostSocket)
    const rejoined = await connect(`nc_player=${guest.playerId()}`, body.code)
    const snap = await nextFrame(rejoined)
    expect(snap).toMatchObject({ type: 'live', you: 's1', snap: true })
    expect(snap.view).toMatchObject({ me: 's1' })
    expect((await hostSawJoin).type).toBe('live')

    const closed = nextFrame(hostSocket)
    hostSocket.send(JSON.stringify({ matchId: matches.get(hostSocket), type: 'leave', commandId: 'leave-host' }))
    expect(await closed).toMatchObject({ type: 'closed' })
    const again = await testApp.fetch(
      new Request(`http://neon.test/api/rooms/${body.code}`, {
        headers: { Upgrade: 'websocket', cookie: `nc_player=${guest.playerId()}` },
      }),
      env,
    )
    expect(again.status).toBe(404)

    rejoined.close()
    hostSocket.close()
  })

  it('a due host grace closes the room and does not play the due turn', async () => {
    const dealt = await dealtHost()
    const seq = dealt.seq
    await rewriteDeadlines(dealt.code, { turn: true, grace: true })
    const closed = nextFrame(dealt.socket)
    expect(await runDurableObjectAlarm(stubFor(dealt.code))).toBe(true)
    expect(await closed).toMatchObject({ type: 'closed' })
    const again = await testApp.fetch(
      new Request(`http://neon.test/api/rooms/${dealt.code}`, { headers: { Upgrade: 'websocket', cookie: dealt.cookie } }),
      env,
    )
    expect(again.status).toBe(404)
    const stored = await runInDurableObject(stubFor(dealt.code), (_instance: unknown, state) => {
      return state.storage.sql.exec('SELECT body FROM room WHERE id = 1').toArray().length
    })
    expect(stored).toBe(0)
    expect(seq).toBeGreaterThan(0)
    dealt.socket.close()
  })

  it('the first missed turn plays for the human and leaves them seated', async () => {
    const dealt = await dealtHost()
    await rewriteDeadlines(dealt.code, { turn: true, grace: false })
    const played = nextFrame(dealt.socket)
    expect(await runDurableObjectAlarm(stubFor(dealt.code))).toBe(true)
    const frame = await played
    expect(frame.type).toBe('live')
    expect(frame.seq).toBeGreaterThan(dealt.seq)
    expect(frame.you).toBe('s0')
    const chair = await runInDurableObject(stubFor(dealt.code), (_instance: unknown, state) => {
      const rows = state.storage.sql.exec<{ body: string }>('SELECT body FROM room WHERE id = 1').toArray()
      const room = JSON.parse(rows[0]?.body ?? '{}') as { chairs: { seatId: string; kind: string; misses?: number }[] }
      return room.chairs.find((item) => item.seatId === 's0')
    })
    expect(chair).toMatchObject({ kind: 'human', misses: 1 })
    dealt.socket.close()
  })

  it('a move the player makes clears an earlier miss, so one more timeout does not hand the chair to a CPU', async () => {
    const dealt = await dealtHost()
    const chair = () =>
      runInDurableObject(stubFor(dealt.code), (_instance: unknown, state) => {
        const rows = state.storage.sql.exec<{ body: string }>('SELECT body FROM room WHERE id = 1').toArray()
        const room = JSON.parse(rows[0]?.body ?? '{}') as { chairs: { seatId: string; kind: string; misses?: number }[] }
        return room.chairs.find((item) => item.seatId === 's0')
      })
    // The host's next decision. A round that ended is dealt again first.
    const myTurn = async (frame: RoomFrame): Promise<RoomFrame> => {
      let live = frame
      for (let i = 0; i < 6 && !live.canAct; i++) {
        const next = nextFrame(dealt.socket)
        dealt.socket.send(JSON.stringify({ matchId: matches.get(dealt.socket), type: 'deal', commandId: crypto.randomUUID() }))
        live = await next
      }
      expect(live.canAct).toBe(true)
      return live
    }
    const timeOut = async (): Promise<RoomFrame> => {
      await rewriteDeadlines(dealt.code, { turn: true, grace: false })
      const played = nextFrame(dealt.socket)
      expect(await runDurableObjectAlarm(stubFor(dealt.code))).toBe(true)
      return played
    }

    const missed = await timeOut()
    expect(await chair()).toMatchObject({ kind: 'human', misses: 1 })

    const turn = await myTurn(missed)
    const acted = nextFrame(dealt.socket)
    // The seed is random, so the decision may be a target pick instead of hit or stay.
    const view = turn.view as { pending?: { kind?: string; card?: { id: string } }; legalTargets?: string[] }
    const to = view.legalTargets?.[0]
    const kind = view.pending?.kind
    const action = kind === 'hitOrStay' ? { type: 'hit' } : kind === 'assign' ? { type: 'assign', cardId: view.pending?.card?.id, to } : { type: kind, to }
    dealt.socket.send(JSON.stringify({ matchId: matches.get(dealt.socket), type: 'act', commandId: 'mine', seq: turn.seq, action }))
    const after = await acted
    expect(after.type).toBe('live')
    expect(await chair()).toMatchObject({ kind: 'human', misses: 0 })

    await myTurn(after)
    const again = await timeOut()
    expect(again).toMatchObject({ type: 'live', you: 's0' })
    expect(await chair()).toMatchObject({ kind: 'human', misses: 1 })
    dealt.socket.close()
  })

  it('a card another player draws face down reaches the table without its real id', async () => {
    const host = client()
    const created = await host.post('/api/rooms', { gameId: 'exploding-kittens', seats: 2 })
    const body = await json<Created>(created)
    const hostSocket = await connect(`nc_player=${host.playerId()}`, body.code)
    const guest = client()
    await guest.post('/api/sessions', { gameId: 'blackjack', config: {} })
    const hostSawGuest = nextFrame(hostSocket)
    const guestSocket = await connect(`nc_player=${guest.playerId()}`, body.code)
    await nextFrame(guestSocket)
    await hostSawGuest
    const dealt = nextFrame(hostSocket)
    const guestDealt = nextFrame(guestSocket)
    hostSocket.send(JSON.stringify({ matchId: matches.get(hostSocket), type: 'deal', commandId: 'd1' }))
    const opening = await dealt
    await guestDealt
    // A kitten on top would be a public DrewKitten. Put an ordinary card there.
    const top = await runInDurableObject(stubFor(body.code), (_instance: unknown, state) => {
      const rows = state.storage.sql.exec<{ body: string }>('SELECT body FROM room WHERE id = 1').toArray()
      const room = JSON.parse(rows[0]?.body ?? '{}') as { match: { state: { draw: (Card & { id: string })[] } } }
      const draw = room.match.state.draw
      const index = draw.findIndex((card) => card.face.title !== 'kitten')
      const [card] = draw.splice(index, 1)
      if (!card) throw new Error('no ordinary card')
      draw.unshift(card)
      state.storage.sql.exec('INSERT OR REPLACE INTO room (id, body) VALUES (1, ?)', JSON.stringify(room))
      return card.id
    })
    type Drew = { type: string; seat?: string; card?: { id: string; face: unknown } | null }
    const drewIn = (frame: RoomFrame) => ((frame as { events?: Drew[] }).events ?? []).find((event) => event.type === 'Drew')
    const hostDrew = nextFrame(hostSocket)
    const guestSaw = nextFrame(guestSocket)
    hostSocket.send(JSON.stringify({ matchId: matches.get(hostSocket), type: 'act', commandId: 'draw', seq: opening.seq, action: { type: 'draw' } }))
    expect(drewIn(await hostDrew)).toMatchObject({ seat: 's0', card: { id: top, face: null } })
    const seen = drewIn(await guestSaw)
    expect(seen).toMatchObject({ seat: 's0', card: { face: null } })
    expect(seen?.card?.id).not.toBe(top)
    expect(seen?.card?.id).toMatch(/^hidden-/)
    hostSocket.close()
    guestSocket.close()
  })

  it('a watcher counts as an eye, holds a CPU seat, and rematch rotates the host', async () => {
    const dealt = await dealtHost()
    const watcher = client()
    await watcher.post('/api/sessions', { gameId: 'blackjack', config: {} })
    const hostSawJoin = nextFrame(dealt.socket)
    const watcherSocket = await connect(`nc_player=${watcher.playerId()}`, dealt.code)
    const watcherFrame = await nextFrame(watcherSocket)
    expect(watcherFrame).toMatchObject({ type: 'live', you: null, eyes: 1, canAct: false })
    expect(await hostSawJoin).toMatchObject({ eyes: 1 })

    const hostSawSit = nextFrame(dealt.socket)
    const watcherSawSit = nextFrame(watcherSocket)
    watcherSocket.send(JSON.stringify({ matchId: matches.get(watcherSocket), type: 'sit', commandId: 'sit-1', seatId: 's1' }))
    expect(await watcherSawSit).toMatchObject({ you: null, eyes: 1 })
    await hostSawSit
    const held = await runInDurableObject(stubFor(dealt.code), (_instance: unknown, state) => {
      const rows = state.storage.sql.exec<{ body: string }>('SELECT body FROM room WHERE id = 1').toArray()
      return JSON.parse(rows[0]?.body ?? '{}') as { holds: { seatId: string }[]; chairs: { seatId: string; kind: string }[] }
    })
    expect(held.holds.map((hold) => hold.seatId)).toEqual(['s1'])
    expect(held.chairs.find((chair) => chair.seatId === 's1')?.kind).toBe('cpu')

    await runInDurableObject(stubFor(dealt.code), (_instance: unknown, state) => {
      const rows = state.storage.sql.exec<{ body: string }>('SELECT body FROM room WHERE id = 1').toArray()
      const room = JSON.parse(rows[0]?.body ?? '{}') as { phase: string }
      room.phase = 'over'
      state.storage.sql.exec('INSERT OR REPLACE INTO room (id, body) VALUES (1, ?)', JSON.stringify(room))
    })
    const hostNext = nextFrame(dealt.socket)
    const watcherNext = nextFrame(watcherSocket)
    dealt.socket.send(JSON.stringify({ matchId: matches.get(dealt.socket), type: 'rematch', commandId: 'again' }))
    const hostAfter = await hostNext
    const watcherAfter = await watcherNext
    expect(hostAfter).toMatchObject({ type: 'live', you: 's3', eyes: 0, canOpen: true, seq: 0 })
    expect(watcherAfter).toMatchObject({ type: 'live', you: 's0', eyes: 0, canOpen: false })
    dealt.socket.close()
    watcherSocket.close()
  })

  it('a nope window is about five seconds and a timeout passes without a miss', async () => {
    const host = client()
    const created = await host.post('/api/rooms', { gameId: 'exploding-kittens' })
    const body = await json<Created>(created)
    const hostSocket = await connect(`nc_player=${host.playerId()}`, body.code)
    const guest = client()
    await guest.post('/api/sessions', { gameId: 'blackjack', config: {} })
    const hostSawGuest = nextFrame(hostSocket)
    const guestSocket = await connect(`nc_player=${guest.playerId()}`, body.code)
    await nextFrame(guestSocket)
    await hostSawGuest
    const dealt = nextFrame(hostSocket)
    const guestDealt = nextFrame(guestSocket)
    hostSocket.send(JSON.stringify({ matchId: matches.get(hostSocket), type: 'deal', commandId: 'd1' }))
    const opening = await dealt
    await guestDealt
    await runInDurableObject(stubFor(body.code), (_instance: unknown, state) => {
      const rows = state.storage.sql.exec<{ body: string }>('SELECT body FROM room WHERE id = 1').toArray()
      const room = JSON.parse(rows[0]?.body ?? '{}') as {
        match: { state: { order: string[]; draw: Card[]; discard: Card[]; removed: Card[]; seats: Record<string, { hand: Card[] }> } }
      }
      const ek = room.match.state
      const take = (title: string): Card => {
        for (const id of ek.order) {
          const hand = ek.seats[id]?.hand ?? []
          const index = hand.findIndex((card) => card.face.title === title)
          const card = index >= 0 ? hand.splice(index, 1)[0] : undefined
          if (card) return card
        }
        for (const pile of [ek.draw, ek.discard, ek.removed]) {
          const index = pile.findIndex((card) => card.face.title === title)
          const card = index >= 0 ? pile.splice(index, 1)[0] : undefined
          if (card) return card
        }
        throw new Error(`no ${title}`)
      }
      ek.seats.s0?.hand.push(take('attack'))
      ek.seats.s1?.hand.push(take('nope'))
      state.storage.sql.exec('INSERT OR REPLACE INTO room (id, body) VALUES (1, ?)', JSON.stringify(room))
    })
    const hostWindow = nextFrame(hostSocket)
    const guestWindow = nextFrame(guestSocket)
    hostSocket.send(JSON.stringify({ matchId: matches.get(hostSocket), type: 'act', commandId: 'atk', seq: opening.seq, action: { type: 'play', title: 'attack' } }))
    const hostLive = await hostWindow
    const guestLive = await guestWindow
    expect(guestLive.view?.pending).toMatchObject({ kind: 'nope', seat: 's1' })
    expect(guestLive).toMatchObject({ actor: 's1', quick: true, canAct: true })
    expect(hostLive.deadline).toBeTypeOf('number')
    expect((hostLive.deadline ?? 0) - Date.now()).toBeGreaterThan(3_000)
    expect((hostLive.deadline ?? 0) - Date.now()).toBeLessThan(6_000)
    await runInDurableObject(stubFor(body.code), (_instance: unknown, state) => {
      const rows = state.storage.sql.exec<{ body: string }>('SELECT body FROM room WHERE id = 1').toArray()
      const room = JSON.parse(rows[0]?.body ?? '{}') as { deadlines: { quick: { dueAt: number } | null } }
      if (room.deadlines.quick) room.deadlines.quick.dueAt = 1
      state.storage.sql.exec('INSERT OR REPLACE INTO room (id, body) VALUES (1, ?)', JSON.stringify(room))
    })
    expect(await runDurableObjectAlarm(stubFor(body.code))).toBe(true)
    const saved = await runInDurableObject(stubFor(body.code), (_instance: unknown, state) => {
      const rows = state.storage.sql.exec<{ body: string }>('SELECT body FROM room WHERE id = 1').toArray()
      return JSON.parse(rows[0]?.body ?? '{}') as {
        chairs: { seatId: string; kind: string; misses?: number }[]
        deadlines: { quick: unknown }
        match: { state: { pending: { kind: string } | null } }
        events: { type: string }[]
      }
    })
    expect(saved.chairs.find((chair) => chair.seatId === 's0')).toMatchObject({ kind: 'human', misses: 0 })
    expect(saved.chairs.find((chair) => chair.seatId === 's1')).toMatchObject({ kind: 'human', misses: 0 })
    expect(saved.deadlines.quick).toBeNull()
    expect(saved.events.some((event) => event.type === 'Passed')).toBe(true)
    hostSocket.close()
    guestSocket.close()
  })

  it('a finished four-seat Flip 7 counts snapshot writes, alarms, and action records', async () => {
    const host = client()
    const created = await host.post('/api/rooms', { gameId: 'flip7' })
    const body = await json<Created>(created)
    const socket = await connect(`nc_player=${host.playerId()}`, body.code)
    await nextFrame(socket)
    const set = nextFrame(socket)
    socket.send(JSON.stringify({ matchId: matches.get(socket), type: 'settings', commandId: 'set1', config: { rig: 'win', difficulty: 'medium' } }))
    await set
    const before = await usageOf(body.code)

    const dealt = nextFrame(socket)
    socket.send(JSON.stringify({ matchId: matches.get(socket), type: 'deal', commandId: 'd1' }))
    const live = await dealt
    expect(live.view).toMatchObject({ pending: { kind: 'hitOrStay', seat: 's0' } })

    const hitWait = nextFrame(socket)
    socket.send(JSON.stringify({ matchId: matches.get(socket), type: 'act', commandId: 'hit', seq: live.seq ?? 0, action: { type: 'hit' } }))
    const hit = await hitWait
    expect(hit.view).toMatchObject({ pending: { kind: 'hitOrStay', seat: 's0' } })

    const stayWait = nextFrame(socket)
    socket.send(JSON.stringify({ matchId: matches.get(socket), type: 'act', commandId: 'stay', seq: hit.seq ?? 0, action: { type: 'stay' } }))
    const done = await stayWait
    expect(done.view).toMatchObject({ stage: 'gameOver' })

    await vi.waitFor(async () => {
      const history = await json<{ rounds: unknown[] }>(host.get('/api/history?gameId=flip7'))
      expect(history.rounds).toEqual([expect.objectContaining({ net: 0, roundNo: 1, summary: { settlements: [], roomOutcome: 'Won · 211 points' } })])
    })
    const after = await usageOf(body.code)
    expect(before).toMatchObject({ saves: 3, setAlarms: 1, deleteAlarms: 1, rowDeletes: 0, requests: 3, actionRecords: 0 })
    expect(after.saves - before.saves).toBe(3)
    expect(after.setAlarms - before.setAlarms).toBe(3) // Two decisions and one durable delivery
    expect(after.deleteAlarms - before.deleteAlarms).toBe(1)
    expect(after.rowDeletes).toBe(0)
    expect(after.requests - before.requests).toBe(3)
    expect(after.actionRecords).toBe(12)
    expect(after.alarmMs).toBe(0)
    expect(after.commandMs).toBeGreaterThan(0)
    expect(after.handlerMs).toBeGreaterThanOrEqual(after.commandMs)
    expect(after.readMs).toBeGreaterThanOrEqual(0)
    socket.close()
  })

  it('recovers participant results and directory closure together after a D1 outage', async () => {
    const host = client()
    const guest = client()
    const wallet = await json(host.get('/api/wallet'))
    await guest.get('/api/wallet')
    const { code } = await json<Created>(host.post('/api/rooms', { gameId: 'flip7', seats: 2 }))
    const socket = await connect('nc_player=' + host.playerId(), code)
    await nextFrame(socket)
    const joined = nextFrame(socket)
    const second = await connect('nc_player=' + guest.playerId(), code)
    await nextFrame(second)
    await joined
    const command = async (ws: WebSocket, body: object) => {
      const result = nextFrame(socket)
      ws.send(JSON.stringify({ matchId: matches.get(ws), ...body, commandId: crypto.randomUUID() }))
      return result
    }
    await command(socket, { type: 'settings', config: { rig: 'bust' } })
    const deal = await command(socket, { type: 'deal' })
    const hit = await command(socket, { type: 'act', seq: deal.seq, action: { type: 'hit' } })
    await env.DB.prepare('ALTER TABLE room_results RENAME TO offline_results').run()
    try {
      const end = await command(second, { type: 'act', seq: hit.seq, action: { type: 'stay' } })
      expect(end.view?.stage).toBe('roundOver')
      expect(await command(socket, { type: 'leave' })).toMatchObject({ type: 'closed' })
      expect(await runInDurableObject(stubFor(code), (_, state) => state.storage.sql.exec('SELECT id FROM pending').toArray().length)).toBe(2)
    } finally {
      await env.DB.prepare('ALTER TABLE offline_results RENAME TO room_results').run()
    }
    await runDurableObjectAlarm(stubFor(code))
    for (const member of [host, guest]) {
      const { rounds } = await json<{ rounds: unknown[] }>(member.get('/api/history'))
      expect(rounds).toHaveLength(1)
      expect(JSON.stringify(rounds)).not.toMatch(/hand|rng|draw|seed/)
    }
    expect(await json(client().get('/api/history'))).toEqual({ rounds: [] })
    expect(await json(host.get('/api/wallet'))).toEqual(wallet)
    expect(await env.DB.prepare('SELECT closed_at FROM room_directory WHERE code=?').bind(code).first('closed_at')).toBeTruthy()
    expect(await runDurableObjectAlarm(stubFor(code))).toBe(false)
  })

  it('keeps one eye per watcher, acknowledges holds once and cancels them on Leave', async () => {
    const { code, socket } = await dealtHost()
    const guest = client()
    await guest.get('/api/wallet')
    const cookie = 'nc_player=' + guest.playerId()
    const watch = await connect(cookie, code)
    const initial = await nextFrame(watch)
    const other = await connect(cookie, code)
    expect(await nextFrame(other)).toMatchObject({ eyes: 1 })
    const seen = nextFrame(socket)
    other.close()
    expect(await seen).toMatchObject({ eyes: 1 })
    const send = async (commandId: string, type: string) => {
      const answer = nextFrame(watch)
      watch.send(JSON.stringify({ type, matchId: initial.matchId, commandId, seatId: 's1' }))
      return answer
    }
    expect(await send('reserve', 'sit')).toMatchObject({ held: 's1', commandId: 'reserve' })
    expect(await send('reserve', 'sit')).toMatchObject({ held: 's1', snap: true })
    expect(await send('leave', 'leave')).toMatchObject({ held: null, eyes: 0 })
    expect(await send('reserve', 'sit')).toMatchObject({ held: null, eyes: 0 })
    watch.close()
    socket.close()
  })

  it('expires an abandoned lobby and cancels grace when the host returns', async () => {
    const host = client()
    const { code } = await json<Created>(host.post('/api/rooms', { gameId: 'flip7' }))
    const alarm = () => runInDurableObject(stubFor(code), (_, state) => state.storage.getAlarm())
    expect(await alarm()).toBeGreaterThan(Date.now() + 119_000)
    const cookie = 'nc_player=' + host.playerId()
    const first = await connect(cookie, code)
    await nextFrame(first)
    const second = await connect(cookie, code)
    await nextFrame(second)
    const seen = nextFrame(second)
    first.close()
    await seen
    expect(await alarm()).toBeNull()
    second.close()
    await vi.waitFor(async () => expect(await alarm()).toBeGreaterThan(Date.now() + 119_000))
    expect(await alarm()).toBeLessThanOrEqual(Date.now() + 120_000)
    const back = await connect(cookie, code)
    await nextFrame(back)
    expect(await alarm()).toBeNull()
    back.close()
    await vi.waitFor(async () => expect(await alarm()).toBeGreaterThan(Date.now() + 119_000))
    await runInDurableObject(stubFor(code), (_, state) => {
      state.storage.sql.exec("UPDATE room SET body=json_set(body, '$.hostDue', 1)")
    })
    await runDurableObjectAlarm(stubFor(code))
    expect(await env.DB.prepare('SELECT closed_at FROM room_directory WHERE code=?').bind(code).first('closed_at')).toBeTruthy()
  })

  it('gives a disconnected host one minute after the deal and cancels it on return', async () => {
    const { code, socket, cookie } = await dealtHost()
    const due = () => runInDurableObject(stubFor(code), (_, state) =>
      state.storage.sql.exec<{ due: number | null }>(
        "SELECT json_extract(body, '$.deadlines.hostGrace.dueAt') AS due FROM room WHERE id = 1",
      ).toArray()[0]?.due,
    )
    socket.close()
    await vi.waitFor(async () => expect(await due()).toBeGreaterThan(Date.now() + 59_000))
    expect(await due()).toBeLessThanOrEqual(Date.now() + 60_000)
    const back = await connect(cookie, code)
    await nextFrame(back)
    expect(await due()).toBeNull()
    back.close()
  })

  it('rejects malformed input, stale matches and a move after its deadline', async () => {
    const { code, socket, seq } = await dealtHost()
    for (const data of ['null', '[]', '{"type":"act","commandId":"a","matchId":"old"}']) {
      const frame = nextFrame(socket)
      socket.send(data)
      expect(await frame).toMatchObject({ type: 'rejected' })
    }
    await rewriteDeadlines(code, { turn: true, grace: false })
    const reply = new Promise<RoomFrame>((resolve) => {
      socket.addEventListener('message', (event) => {
        const frame = JSON.parse(String(event.data)) as RoomFrame
        if (frame.commandId === 'late') resolve(frame)
      })
    })
    socket.send(JSON.stringify({ matchId: matches.get(socket), commandId: 'late', type: 'act', seq, action: { type: 'hit' } }))
    expect(await reply).toMatchObject({ type: 'rejected', reason: 'seq' })
    socket.close()
  })

  it('limits failed joins across requests and expires the window', async () => {
    const { allowFailedJoin } = await import('../src/rooms')
    for (let n = 0; n < 10; n++) expect(await allowFailedJoin(env.DB, 'test', n)).toBe(true)
    expect(await allowFailedJoin(env.DB, 'test', 10)).toBe(false)
    expect(await allowFailedJoin(env.DB, 'different', 10)).toBe(true)
    expect(await allowFailedJoin(env.DB, 'test', 60_000)).toBe(true)
  })

  it('answers 404 for a bad code and 400 for a game with no rooms', async () => {
    const p = client()
    await p.post('/api/sessions', { gameId: 'flip7', config: { opponents: 1 } })
    expect((await p.get('/api/rooms/IIII')).status).toBe(400)
    const missing = await testApp.fetch(
      new Request('http://neon.test/api/rooms/ZZZZ', {
        headers: { Upgrade: 'websocket', cookie: `nc_player=${p.playerId()}` },
      }),
      env,
    )
    expect(missing.status).toBe(404)
    expect((await p.post('/api/rooms', { gameId: 'blackjack' })).status).toBe(400)
    expect((await p.post('/api/rooms', { gameId: 'flip7', seats: 1 })).status).toBe(400)
    expect((await p.post('/api/rooms', { gameId: 'flip7', seats: 9 })).status).toBe(400)
  })
})

it('accepts one explicit nickname and remembers the actual lobby settings across reconnect', async () => {
  const host = client()
  const { code } = await json<Created>(host.post('/api/rooms', { gameId: 'exploding-kittens', seats: 3, difficulty: 'hard' }))
  expect((await host.post('/api/rooms/profile/name', { name: 'Card Queen' })).status).toBe(200)
  expect((await host.post('/api/rooms/profile/name', { name: 'Other' })).status).toBe(409)
  const socket = await connect('nc_player=' + host.playerId(), code)
  const frame = await nextFrame(socket)
  expect(frame).toMatchObject({ capacity: 3, difficulty: 'hard', seats: [{ name: 'Card Queen' }] })
  const update = nextFrame(socket)
  socket.send(JSON.stringify({ matchId: frame.matchId, type: 'settings', commandId: 'set', config: { turnMs: 60000, quickMs: 10000 } }))
  expect(await update).toMatchObject({ turnMs: 60000, quickMs: 10000, difficulty: 'hard' })
  const dealt = nextFrame(socket)
  socket.send(JSON.stringify({ matchId: frame.matchId, type: 'deal', commandId: 'deal' }))
  const next = await dealt
  expect(next.seats).toHaveLength(3)
  expect(next.seats?.[1]).toMatchObject({ kind: 'cpu', difficulty: 'hard' })
  expect(next.deadline).toBeGreaterThan(Date.now() + 55000)
  socket.close()
})

it('rotates Kittens into an undealt match and rejects commands from the old one', async () => {
  const host = client()
  const { code } = await json<Created>(host.post('/api/rooms', { gameId: 'exploding-kittens', seats: 2 }))
  const socket = await connect('nc_player=' + host.playerId(), code)
  const original = await nextFrame(socket)
  const send = (type: string, commandId: string, matchId = original.matchId) => {
    const answer = nextFrame(socket)
    socket.send(JSON.stringify({ matchId, commandId, type }))
    return answer
  }
  await send('deal', 'first')
  await runInDurableObject(stubFor(code), (_, state) => {
    state.storage.sql.exec("UPDATE room SET body=json_set(body, '$.phase', 'over')")
  })
  const ready = await send('rematch', 'rotate')
  expect(ready).toMatchObject({ phase: 'ready', deadline: null, canAct: false, canOpen: true, you: 's1', view: null })
  expect(ready.matchId).not.toBe(original.matchId)
  expect(await send('deal', 'delayed')).toMatchObject({ type: 'rejected', reason: 'seq' })
  const second = await send('deal', 'start', ready.matchId)
  expect(second.view?.me).toBe('s1')
  expect(second.seq).toBeGreaterThan(0)
  socket.close()
})
