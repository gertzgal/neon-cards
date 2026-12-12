import type { LiveRoom } from '@neon-cards/room'

interface Result {
  player: string
  session: string
  game: string
  round: number
  summary: string
  time: number
}

/** Only copy public end-of-round fields. Never persist a player's private view in shared history. */
export class RoomResults {
  constructor(private readonly sql: SqlStorage, private readonly db: D1Database) {
    sql.exec('CREATE TABLE IF NOT EXISTS pending (id TEXT PRIMARY KEY, body TEXT NOT NULL)')
  }

  enqueue(room: LiveRoom) {
    if (room.phase !== 'between' && room.phase !== 'over') return
    const { round = 1, winner, totals } = room.match.state as { round?: number; winner?: string; totals?: Record<string, number> }
    if (!round) return
    const time = Date.now()
    for (const chair of room.chairs) {
      const player = chair.kind === 'human' ? chair.playerId : chair.kind === 'cpu' ? chair.away : null
      if (!player) continue
      const score = totals?.[chair.seatId]
      const outcome = winner ? (winner === chair.seatId ? 'Won' : 'Lost') : 'Round complete'
      const roomOutcome = score === undefined ? outcome : outcome + ' · ' + score + ' points'
      const result: Result = { player, session: room.historyId, game: room.gameId, round, time,
        summary: JSON.stringify({ settlements: [], roomOutcome }) }
      this.sql.exec('INSERT OR IGNORE INTO pending VALUES (?, ?)', room.historyId + '/' + round + '/' + chair.seatId, JSON.stringify(result))
    }
  }

  pending() {
    return this.sql.exec('SELECT 1 FROM pending LIMIT 1').toArray().length > 0
  }

  async deliver(code?: string) {
    const rows = this.sql.exec<{ id: string; body: string }>('SELECT id, body FROM pending LIMIT 40').toArray()
    const statements = rows.map(({ id, body }) => {
      const r = JSON.parse(body) as Result
      return this.db.prepare('INSERT INTO room_results (id,player_id,session_id,game_id,round_no,summary_json,created_at) VALUES (?,?,?,?,?,?,?) ON CONFLICT DO NOTHING')
        .bind(id, r.player, r.session, r.game, r.round, r.summary, r.time)
    })
    if (code) statements.push(this.db.prepare('UPDATE room_directory SET closed_at = ? WHERE code = ? AND closed_at IS NULL').bind(Date.now(), code))
    if (!statements.length) return
    await this.db.batch(statements)
    for (const { id } of rows) this.sql.exec('DELETE FROM pending WHERE id = ?', id)
  }
}
