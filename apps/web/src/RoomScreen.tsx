import { useEffect, useState } from 'react'
import type { LiveFrame } from '@neon-cards/room'
import { findGame } from './games'
import { navigate } from './router'
import { RoomSetup } from './RoomSetup'
import { HudIcons } from './shell/Hud'
import { Sheet } from './shell/Sheet'
import { useRoom, messages } from './useRoom'

function Countdown({ frame }: { frame: LiveFrame }) {
  const [now, setNow] = useState(Date.now)
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 200)
    return () => window.clearInterval(timer)
  }, [])
  if (!frame.deadline) return null
  const who = frame.canAct ? 'You' : frame.seats.find((seat) => seat.id === frame.actor)?.name
  return <span className="room-chip clock" data-testid="room-clock">
    {who} · {frame.quick && 'Nope? '}{Math.max(0, Math.ceil((frame.deadline - now) / 1000))}s
  </span>
}

export function RoomScreen({ code }: { code: string }) {
  return <Room key={code} code={code} />
}

function Room({ code }: { code: string }) {
  const room = useRoom(code)
  const { frame, status } = room
  const [ending, setEnding] = useState(false)
  if (!frame || status !== 'open') {
    const waiting = status === 'connecting' || status === 'reconnecting'
    return <div className="screen room" data-testid="room-screen" data-state={status}>
      <main className="panel">
        <p role="status" data-testid={'room-' + (waiting ? 'joining' : status)}>{status !== 'open' && messages[status]}</p>
        {!waiting && <button className="btn" data-testid="room-retry" onClick={room.retry}>Retry</button>}
        <button className="btn" onClick={() => navigate({ name: 'home' })}>Home</button>
      </main>
    </div>
  }
  const you = frame.you ?? (frame.type === 'live' ? frame.backSeat : null)
  const nickname = frame.seats.find((seat) => seat.id === you)?.name
  const plugin = findGame(frame.gameId)
  const live = frame.type === 'live' && frame.phase !== 'ready'
  const openCpu = frame.type === 'live' && !you && !frame.held ? frame.seats.filter((seat) => frame.available.includes(seat.id)) : []
  const bar = (
    <div className={live ? 'room-chips' : 'room-bar'} data-testid="room-bar">
        <span className="room-chip" data-testid="room-code">
          {code}
        </span>
        {nickname && (
          <span className="room-chip" data-testid="nickname">
            {nickname}
          </span>
        )}
        <span className="room-chip" data-testid="spectator-count">
          {frame?.eyes ?? 0}
        </span>
        {!live && frame.canOpen && (
          <button type="button" className="room-chip main" data-testid="room-deal" disabled={room.busy} onClick={room.deal}>
            Deal
          </button>
        )}
        {frame?.type === 'live' && frame.backSeat && (
          <button type="button" className="room-chip main" data-testid="room-back" disabled={room.busy} onClick={room.back}>
            I'm back
          </button>
        )}
        {frame.type === 'live' && frame.canRematch && (
          <button type="button" className="room-chip main" data-testid="room-rematch" disabled={room.busy} onClick={room.rematch}>
            Rematch
          </button>
        )}
        {live && <Countdown frame={frame} />}
        {live && (frame.phase === 'between' || frame.phase === 'over') && !frame.host && (
          <span className="room-chip" role="status" data-testid="room-waiting">
            Waiting for host
          </span>
        )}
        {!you && <span className="room-chip">{frame.type === 'live' && frame.held ? 'Reserved · next round' : 'Watching'}</span>}
        {frame.type === 'live' && frame.backSeat && <span className="room-chip">Bot playing for you</span>}
        {openCpu.map((seat) => (
          <button key={seat.id} type="button" className="room-chip" data-testid={`sit-${seat.id}`} disabled={room.busy} onClick={() => room.sit(seat.id)}>
            Take {seat.name}
          </button>
        ))}
        {room.status === 'open' && (
          <button type="button" className="room-chip" disabled={room.busy} data-testid="room-leave" onClick={() => (frame.host ? setEnding(true) : void room.leave())}>
            Leave
          </button>
        )}
    </div>
  )

  return (
    <div className="screen room" data-testid="room-screen" data-you={you ?? ''} data-state={room.status}>
      {room.error && <p className="room-error" role="alert">{room.error}</p>}
      {ending && (
        <Sheet testId="room-end" title="End the room?" contain onClose={() => setEnding(false)}>
          <p className="dim">You are the host. Leaving closes the room for everyone.</p>
          <button type="button" className="btn main wide" data-testid="room-end-confirm" disabled={room.busy} onClick={() => { setEnding(false); void room.leave() }}>
            End room
          </button>
          <button type="button" className="btn wide" data-testid="room-end-cancel" data-autofocus onClick={() => setEnding(false)}>
            Keep playing
          </button>
        </Sheet>
      )}
      <div className="room-body">
        {!live && <main className="room-lobby">
          <h1>{plugin?.rules.meta.title}</h1>
          {bar}
          <p>{frame.host ? (frame.type === 'lobby' ? 'Share the code, then deal when everyone is ready.' : 'New match · Deal when everyone is ready.') : 'Waiting for the host to deal.'}</p>
          <ul className="room-seats" data-testid="room-seats">
            {frame.seats.map((seat) => <li key={seat.id} data-testid={'seat-' + seat.id}>{seat.name}{seat.id === you && ' · You'}{frame.type === 'lobby' && seat.id === 's0' && ' · Host'}</li>)}
          </ul>
          {frame.type === 'lobby' && <RoomSetup frame={frame} configure={room.configure} busy={room.busy} />}
          {plugin && <HudIcons guide={plugin.guide} gameId={frame.gameId} />}
        </main>}
        {live && plugin && (
          <plugin.Table
            key={[frame.matchId, you, frame.canAct || frame.phase !== 'playing' ? frame.seq : 'watch'].join('/')}
            seats={frame.seats}
            humanSeat={you ?? ''}
            view={frame.view}
            events={room.events}
            wallet={null}
            // The table listens for keys on the window. An open sheet must not let Enter deal or H hit.
            busy={room.busy || ending || (!!frame.backSeat && !frame.canOpen)}
            act={frame.canOpen ? room.deal : room.act}
            canOpen={frame.canOpen}
            hudIcons={<HudIcons guide={plugin.guide} gameId={frame.gameId} />}
            hudCenter={bar}
          />
        )}
      </div>
    </div>
  )
}
