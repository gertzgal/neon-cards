import { useEffect, useState } from 'react'
import type { LobbyFrame } from '@neon-cards/room'
import { api } from './api'

export function RoomSetup({ frame, configure, busy }: {
  frame: LobbyFrame
  configure(config: Record<string, unknown>): Promise<void>
  busy: boolean
}) {
  const [canName, setCanName] = useState(false)
  const [name, setName] = useState('')
  const [error, setError] = useState('')
  const [copied, setCopied] = useState(false)
  const link = window.location.origin + '/r/' + frame.code
  useEffect(() => {
    void api.roomName().then((profile) => setCanName(!profile.locked), () => setCanName(false))
  }, [])
  const fields = [
    { key: 'seats', title: 'Seats', value: frame.capacity, options: [2, 3, 4] },
    { key: 'difficulty', title: 'Bots', value: frame.difficulty, options: ['easy', 'medium', 'hard'] },
    { key: 'turnMs', title: 'Turn', value: frame.turnMs, options: [15000, 30000, 60000] },
    ...(frame.gameId === 'exploding-kittens' ? [{ key: 'quickMs', title: 'Nope', value: frame.quickMs, options: [5000, 10000] }] : []),
  ]
  const label = (v: string | number) => typeof v === 'number' && v > 1000 ? (v / 1000) + 's' : v
  return <>
    <div className="room-options">
      {fields.map((field) => (
        <label key={field.key}>{field.title}
          {frame.host ? (
            <select data-testid={'room-' + (field.key === 'seats' ? 'capacity' : field.key)} value={field.value} disabled={busy} onChange={(event) => {
              const value = event.target.value
              void configure({ [field.key]: field.key === 'difficulty' ? value : Number(value) })
            }}>
              {field.options.map((value) => <option key={value} value={value}
                disabled={field.key === 'seats' && frame.seats.some((seat) => Number(seat.id.slice(1)) >= Number(value))}>
                {label(value)}
              </option>)}
            </select>
          ) : <strong>{label(field.value)}</strong>}
        </label>
      ))}
    </div>
    <p>{frame.seats.length} of {frame.capacity} seated · Empty seats become bots</p>
    <button className="room-chip" onClick={() => {
      if (!navigator.clipboard) return setError(link)
      void navigator.clipboard.writeText(link).then(() => setCopied(true), () => setError(link))
    }}>{copied ? 'Link copied' : 'Copy invite link'}</button>
    {canName && <details>
      <summary>Choose your name once</summary>
      <form onSubmit={(event) => {
        event.preventDefault()
        void api.chooseName(name).then(() => window.location.reload(), (err: unknown) => {
          setError(err instanceof Error ? err.message : 'Could not save your name')
        })
      }}>
        <input aria-label="Nickname" placeholder="Your name" value={name} maxLength={12} required onChange={(e) => setName(e.target.value)} />
        <button className="room-chip">Save permanently</button>
      </form>
    </details>}
    {error && <p role="alert">{error}</p>}
  </>
}
