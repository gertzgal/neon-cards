import type { Lobby, LobbyChair } from './lobby'
import { randomNickname } from './nickname'

export type RoomDifficulty = 'easy' | 'medium' | 'hard'

export interface RoomSeat {
  id: string
  kind: 'human' | 'cpu' | 'house'
  name: string
  difficulty?: RoomDifficulty
}

export interface LiveHuman {
  kind: 'human'
  seatId: string
  playerId: string
  nickname: string
  misses: 0 | 1
}

export interface LiveCpu {
  kind: 'cpu'
  seatId: string
  name: string
  difficulty: RoomDifficulty
  away: string | null
}

export interface LiveHouse {
  kind: 'house'
  seatId: string
  name: string
}

export type LiveChair = LiveHuman | LiveCpu | LiveHouse

function isDifficulty(value: string | undefined): value is RoomDifficulty {
  return value === 'easy' || value === 'medium' || value === 'hard'
}

/**
 * Humans keep their lobby chairs. Open chairs become CPUs. Rotate stays 0, so the host is index 0.
 * The caller appends house seats. This list does not add `config.opponents` on top.
 */
export function roomSeats(room: Lobby, difficulty: RoomDifficulty): RoomSeat[] {
  const names = new Set(room.chairs.map((c) => c.nickname?.toLowerCase()))
  let index = 0
  return room.chairs.map((chair) => {
    if (chair.playerId && chair.nickname) {
      return { id: chair.seatId, kind: 'human' as const, name: chair.nickname }
    }
    let name: string
    do {
      // The random match id supplies a stable starting point across the 64 name pairs.
      const n = (room.historyId.charCodeAt(0) + index++ * 13) % 64
      let first = true
      name = randomNickname(() => {
        if (!first) return n % 8
        first = false
        return Math.floor(n / 8)
      })
    } while (names.has(name.toLowerCase()))
    names.add(name.toLowerCase())
    return { id: chair.seatId, kind: 'cpu' as const, name, difficulty }
  })
}

export function liveChairs(lobbyChairs: readonly LobbyChair[], seats: readonly RoomSeat[]): LiveChair[] {
  return seats.map((seat) => {
    if (seat.kind === 'house') return { kind: 'house', seatId: seat.id, name: seat.name }
    if (seat.kind === 'cpu') {
      return {
        kind: 'cpu',
        seatId: seat.id,
        name: seat.name,
        difficulty: isDifficulty(seat.difficulty) ? seat.difficulty : 'medium',
        away: null,
      }
    }
    const source = lobbyChairs.find((chair) => chair.seatId === seat.id)
    if (!source?.playerId) throw new Error(`human seat "${seat.id}" has no player`)
    return { kind: 'human', seatId: seat.id, playerId: source.playerId, nickname: seat.name, misses: 0 }
  })
}
