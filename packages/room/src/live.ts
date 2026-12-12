import type { Deadlines } from './clock'
import type { LiveFrame, PresenceRow } from './lobby'
import type { Hold } from './rematch'
import type { LiveChair, RoomSeat } from './seats'

export interface EngineMatch {
  gameId: string
  version: number
  seed: string
  config: unknown
  seats: RoomSeat[]
  state: unknown
  rng: string
  seq: number
}

export interface LiveRoom {
  kind: 'live'
  code: string
  gameId: string
  hostId: string
  historyId: string
  turnMs: number
  quickMs: number
  config: unknown
  chairs: LiveChair[]
  watching: string[]
  holds: Hold[]
  present: PresenceRow[]
  deadlines: Deadlines
  match: EngineMatch
  generation: number
  phase: 'ready' | 'playing' | 'between' | 'over'
  events: unknown[]
}

export function isLive(state: { kind: string }): state is LiveRoom {
  return state.kind === 'live'
}

export function owns(chair: LiveChair, player: string) {
  return chair.kind === 'human' ? chair.playerId === player : chair.kind === 'cpu' && chair.away === player
}

export function leaveLive(room: LiveRoom, playerId: string): LiveRoom | { kind: 'closed'; code: string } {
  if (playerId === room.hostId) return { kind: 'closed', code: room.code }
  return {
    ...room,
    holds: room.holds.filter((hold) => hold.playerId !== playerId),
    watching: room.watching.filter((id) => id !== playerId),
    present: room.present.filter((row) => row.playerId !== playerId),
  }
}

export function watchLive(room: LiveRoom, playerId: string): LiveRoom {
  const seated = room.chairs.some((chair) => owns(chair, playerId))
  if (seated || room.watching.includes(playerId)) return room
  return { ...room, watching: [...room.watching, playerId] }
}

export function displaySeats(chairs: readonly LiveChair[]): LiveFrame['seats'] {
  return chairs.map((chair) => {
    if (chair.kind === 'human') return { id: chair.seatId, kind: 'human' as const, name: chair.nickname }
    if (chair.kind === 'house') return { id: chair.seatId, kind: 'house' as const, name: chair.name }
    if (chair.away) return { id: chair.seatId, kind: 'cpu' as const, name: chair.name }
    return { id: chair.seatId, kind: 'cpu' as const, name: chair.name, difficulty: chair.difficulty }
  })
}

/**
 * A face-down card that another seat received has no public identity. Its real id would let a client
 * that once saw the face (a peek, a card it gave away) follow that card through a shuffle.
 * The seat that received the card keeps the real id, because its own hand shows it.
 */
export function maskHidden(events: unknown, seat: string, seq: number): unknown {
  if (!Array.isArray(events)) return events
  return events.map((event: unknown, index) => {
    if (typeof event !== 'object' || event === null) return event
    const { card, seat: owner } = event as { card?: unknown; seat?: unknown }
    if (typeof card !== 'object' || card === null || owner === seat) return event
    const hidden = card as { id?: unknown; face?: unknown }
    if (hidden.face !== null || typeof hidden.id !== 'string') return event
    return { ...event, card: { ...card, id: `hidden-${seq}-${index}` } }
  })
}

export function liveFrame(input: {
  room: LiveRoom
  playerId: string
  view: unknown
  events: unknown
  snap: boolean
  canAct: boolean
  canOpen: boolean
}): LiveFrame {
  const { room, playerId } = input
  const decision = room.deadlines.quick ?? room.deadlines.turn
  const mine = input.room.chairs.find((chair) => chair.kind === 'human' && chair.playerId === input.playerId)
  return {
    type: 'live',
    code: input.room.code,
    gameId: input.room.gameId,
    host: input.playerId === input.room.hostId,
    you: mine?.seatId ?? null,
    canAct: input.canAct,
    canOpen: input.canOpen,
    seats: displaySeats(input.room.chairs),
    eyes: input.room.watching.length,
    seq: input.room.match.seq,
    view: input.view,
    events: input.events,
    snap: input.snap,
    phase: room.phase,
    matchId: room.historyId,
    canRematch: room.phase === 'over' && playerId === room.hostId,
    actor: decision?.seatId ?? null,
    deadline: decision?.dueAt ?? null,
    quick: room.deadlines.quick !== null,
    held: room.holds.find((hold) => hold.playerId === playerId)?.seatId ?? null,
    available: room.chairs.filter((chair) => chair.kind === 'cpu' && !chair.away && !room.holds.some((hold) => hold.seatId === chair.seatId)).map((chair) => chair.seatId),
    backSeat: coveredSeat(input.room, input.playerId),
  }
}

function coveredSeat(room: LiveRoom, playerId: string): string | null {
  const chair = room.chairs.find((item) => item.kind === 'cpu' && item.away === playerId)
  return chair?.seatId ?? null
}
