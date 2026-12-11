import { mintCode, parseCode, randomNickname } from '@neon-cards/room'
import { and, eq, isNull } from 'drizzle-orm'
import { schema, type Db } from './db'

function byte(): number {
  const buf = new Uint8Array(1)
  crypto.getRandomValues(buf)
  return buf[0] ?? 0
}

export async function nicknameFor(db: Db, playerId: string): Promise<string> {
  const row = await db
    .select({ nickname: schema.players.nickname, locked: schema.players.nicknameLocked })
    .from(schema.players)
    .where(eq(schema.players.id, playerId))
    .get()
  if (row?.nickname) return row.nickname
  const nickname = randomNickname(byte)
  await db.update(schema.players).set({ nickname })
    .where(and(eq(schema.players.id, playerId), isNull(schema.players.nickname)))
  const saved = await db.select().from(schema.players).where(eq(schema.players.id, playerId)).get()
  return saved?.nickname ?? nickname
}

export async function mintUnique(db: Db): Promise<string> {
  for (let i = 0; i < 8; i++) {
    const code = mintCode(byte)
    const existing = await db
      .select({ code: schema.roomDirectory.code })
      .from(schema.roomDirectory)
      .where(eq(schema.roomDirectory.code, code))
      .get()
    if (!existing) return code
  }
  throw new Error('could not mint a room code')
}

/** False when this player is over the failed-join limit. */
export async function allowFailedJoin(db: D1Database, playerId: string, now = Date.now()) {
  const [, insert] = await db.batch([
    db.prepare('DELETE FROM failed_joins WHERE failed_at <= ?').bind(now - 60_000),
    db.prepare('INSERT INTO failed_joins SELECT ?, ? WHERE (SELECT COUNT(*) FROM failed_joins WHERE player_id = ?) < 10')
      .bind(playerId, now, playerId),
  ])
  return insert?.meta.changes === 1
}

export { parseCode }
