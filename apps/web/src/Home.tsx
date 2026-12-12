import { useRoomAccess } from './room-access'
import { useEffect, useState, type FormEvent } from 'react'
import { api } from './api'
import { games } from './games'
import { Link, navigate } from './router'
import { Hud } from './shell/Hud'
import { Sheet } from './shell/Sheet'

const CODE = /^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{4}$/

export function Home() {
  const rooms = useRoomAccess()
  const [code, setCode] = useState('')
  const [choosing, setChoosing] = useState(false)
  const [error, setError] = useState('')

  const join = (event: FormEvent) => {
    event.preventDefault()
    const next = code.trim().toUpperCase()
    if (!CODE.test(next)) {
      setError('Enter the 4-character code')
      return
    }
    navigate({ name: 'room', code: next })
  }

  return (
    <div className="screen home">
      <Hud history={{ name: 'history', gameId: null }} />
      <main className="lobby">
        <h1 className="logo" data-testid="app-title">
          Neon Cards
        </h1>
        <ul className="game-list" data-testid="game-list">
          {games.map(({ rules: { definition, meta } }) => (
            <li key={definition.id}>
              <Link to={{ name: 'game', gameId: definition.id }} className="game-tile" data-testid={`game-${definition.id}`}>
                <span className="game-title">{meta.title}</span>
              </Link>
            </li>
          ))}
        </ul>
        {games.length === 0 && (
          <p className="dim" data-testid="game-list-empty">
            The tables are being set up. Check back soon.
          </p>
        )}
        {rooms && <section className="friends">
          <button type="button" className="btn main wide" data-testid="play-with-friends" onClick={() => { setError(''); setChoosing(true) }}>
            Play with friends
          </button>
          {choosing && <FriendsPicker onClose={() => setChoosing(false)} />}
          <form className="room-join" onSubmit={join}>
            <input
              data-testid="room-code-input"
              aria-label="Room code"
              placeholder="Code"
              maxLength={4}
              value={code}
              autoCapitalize="characters"
              onChange={(event) => setCode(event.target.value.toUpperCase())}
            />
            <button type="submit" className="btn" data-testid="room-join">
              Join
            </button>
          </form>
          {error && (
            <p className="dim" data-testid="friends-error">
              {error}
            </p>
          )}
        </section>}
      </main>
    </div>
  )
}

const roomGames = games.filter(({ rules: { definition } }) =>
  definition.id === 'flip7' || definition.id === 'exploding-kittens',
)

function FriendsPicker({ onClose }: { onClose(): void }) {
  const [opening, setOpening] = useState<string | null>(null)
  const [error, setError] = useState('')

  useEffect(() => {
    if (!opening) return
    let dismissed = false
    void api.createRoom(opening).then(
      ({ code }) => {
        if (dismissed) return
        window.history.pushState(null, '', `/r/${code}${window.location.search}`)
        window.dispatchEvent(new PopStateEvent('popstate'))
      },
      () => {
        if (dismissed) return
        setOpening(null)
        setError('Could not open a room. Try again.')
      },
    )
    return () => { dismissed = true }
  }, [opening])

  return (
    <Sheet title="Choose a game" testId="friends-picker" contain onClose={onClose}>
      <div className="friends">
        {roomGames.map(({ rules: { definition, meta } }, index) => (
          <button
            key={definition.id}
            type="button"
            className="btn wide"
            data-autofocus={index === 0 ? '' : undefined}
            data-testid={`friends-${definition.id}`}
            disabled={opening !== null}
            onClick={() => { setError(''); setOpening(definition.id) }}
          >
            {opening === definition.id ? 'Opening…' : meta.title}
          </button>
        ))}
        {error && <p role="alert" data-testid="friends-error">{error}</p>}
      </div>
    </Sheet>
  )
}
