import { useCallback, useEffect, useRef, useState } from 'react'
import type { GameEvent } from '@neon-cards/engine'
import type { LiveFrame, LobbyFrame, OutFrame } from '@neon-cards/room'
import type { EventBatch } from '@neon-cards/ui'
import { api } from './api'
import { navigate } from './router'

type Frame = LobbyFrame | LiveFrame
type Failure = 'missing' | 'limited' | 'full' | 'closed' | 'offline'
type Status = Failure | 'connecting' | 'reconnecting' | 'open'
type Wire = (OutFrame & { commandId?: string }) | { type: 'unavailable'; reason: Failure }
interface Pending {
  id: string
  leave: boolean
  finish(): void
}

export const messages = {
  connecting: 'Joining…', reconnecting: 'Connection lost. Rejoining…', offline: 'Could not reach this room. Check your connection.',
  full: 'All seats are taken. Try again after the deal to watch.', limited: 'Too many attempts. Try again in a minute.',
  closed: 'This room is closed.', missing: 'No room with that code.',
}

export function useRoom(code: string) {
  const [status, setStatus] = useState<Status>('connecting')
  const [attempt, setAttempt] = useState(0)
  const [frame, setFrame] = useState<Frame | null>(null)
  const [events, setEvents] = useState<EventBatch>({ id: 0, events: [] })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const socket = useRef<WebSocket | null>(null)
  const latest = useRef<Frame | null>(null)
  const pending = useRef<Pending | null>(null)
  const send = useCallback((body: Record<string, unknown>) => {
    const ws = socket.current
    const current = latest.current
    if (!current || !ws || ws.readyState !== WebSocket.OPEN || pending.current) return Promise.resolve()
    const id = crypto.randomUUID()
    setBusy(true)
    setError('')
    return new Promise<void>((finish) => {
      pending.current = { id, leave: body.type === 'leave', finish }
      ws.send(JSON.stringify({ ...body, commandId: id, matchId: current.matchId }))
    })
  }, [])

  useEffect(() => {
    let stopped = false
    let timer = 0
    let generation = 0
    let hiddenAt = 0
    let failures = 0
    let rigSent = false
    let identified = false
    let joined = false
    const settle = (success = false) => {
      const request = pending.current
      pending.current = null
      request?.finish()
      setBusy(false)
      if (success && request?.leave) navigate({ name: 'home' })
    }
    const end = (reason: Status) => {
      generation++
      window.clearTimeout(timer)
      socket.current?.close()
      socket.current = null
      latest.current = null
      setFrame(null)
      setStatus(reason)
      settle(reason === 'closed')
    }
    const retry = () => {
      if (stopped) return
      end(failures >= 5 ? 'offline' : 'reconnecting')
      // Keep trying for an established room even after showing the manual retry.
      if (failures < 5 || joined) timer = window.setTimeout(connect, Math.min(200 * 2 ** failures++, 4000))
    }
    function connect() {
      const current = ++generation
      // A tab returning with an apparently open socket needs a fresh snapshot.
      // Keep the table mounted, but don't send commands against its old turn.
      const retained = latest.current
      if (retained) {
        socket.current?.close()
        socket.current = null
        latest.current = null
        settle()
        setBusy(true)
      }
      // The identity cookie survives transport failures. Do not spend host grace
      // waiting on a second HTTP round trip for each replacement socket.
      const identity = identified ? Promise.resolve() : api.wallet()
      void identity.then(() => {
        if (stopped || current !== generation) return
        identified = true
        const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:'
        const ws = new WebSocket(proto + '//' + window.location.host + '/api/rooms/' + code + '?errors=frame')
        socket.current = ws
        timer = window.setTimeout(() => {
          if (socket.current !== ws) return
          retry()
        }, 2500)
        ws.onmessage = (event) => {
          if (stopped || ws !== socket.current) return
          window.clearTimeout(timer)
          const msg = JSON.parse(String(event.data)) as Wire
          if (msg.type === 'unavailable' || msg.type === 'closed') {
            stopped = true
            return end(msg.type === 'closed' ? 'closed' : msg.reason)
          }
          if (msg.type === 'rejected') {
            if (pending.current?.id === msg.commandId) settle()
            setError(msg.reason === 'hold' ? 'Seat already held.' : msg.reason === 'seq' ? 'The turn changed.' : 'That move is unavailable.')
            return
          }
          joined = true
          failures = 0
          if (!latest.current && retained) setBusy(false)
          const previous = latest.current ?? retained
          latest.current = msg
          if (msg.type === 'live' && (previous?.type !== 'live' || previous.seq !== msg.seq ||
            previous.matchId !== msg.matchId || previous.you !== msg.you || previous.backSeat !== msg.backSeat)) {
            const batch = !msg.snap && Array.isArray(msg.events) ? msg.events as GameEvent[] : []
            setEvents((old) => ({ id: old.id + 1, events: batch }))
            setError('')
          }
          if (pending.current?.id === msg.commandId) settle(true)
          setFrame(msg)
          setStatus('open')
          const rig = new URLSearchParams(window.location.search).get('rig')
          if (msg.type === 'lobby' && msg.host && rig && !rigSent) {
            rigSent = true
            void send({ type: 'settings', config: { rig } })
          }
        }
        ws.onclose = () => {
          if (!stopped && socket.current === ws) retry()
        }
      }, () => { if (current === generation) retry() })
    }
    function offline() {
      if (!stopped) end('offline')
    }
    function resume() {
      if (stopped) return
      end('reconnecting')
      failures = 0
      connect()
    }
    function visibility() {
      if (document.hidden) {
        hiddenAt = Date.now()
        return
      }
      // A suspended browser can still report OPEN for a dead socket.
      if (!latest.current) resume()
      else if (hiddenAt && Date.now() - hiddenAt > 2500) connect()
      hiddenAt = 0
    }
    window.addEventListener('offline', offline)
    window.addEventListener('online', resume)
    document.addEventListener('visibilitychange', visibility)
    connect()
    return () => {
      stopped = true
      window.removeEventListener('offline', offline)
      window.removeEventListener('online', resume)
      document.removeEventListener('visibilitychange', visibility)
      window.clearTimeout(timer)
      socket.current?.close()
      socket.current = null
      latest.current = null
      pending.current?.finish()
      pending.current = null
    }
  }, [code, attempt, send])

  const act = useCallback((action: unknown) => {
    const live = latest.current
    if (live?.type !== 'live' || !live.canAct) return Promise.resolve()
    return send({ type: 'act', seq: live.seq, action })
  }, [send])

  return {
    frame, busy, events, status, error, act,
    retry: () => { setStatus('connecting'); setAttempt((n) => n + 1) },
    configure: (config: Record<string, unknown>) => send({ type: 'settings', config }),
    deal: () => send({ type: 'deal' }),
    back: () => send({ type: 'back' }),
    rematch: () => send({ type: 'rematch' }),
    sit: (seatId: string) => send({ type: 'sit', seatId }),
    leave: () => send({ type: 'leave' }),
  }
}
