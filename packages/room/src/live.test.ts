import { describe, expect, it } from 'vitest'
import { maskHidden } from './live'

describe('maskHidden', () => {
  const drew = { type: 'Drew', seat: 's0', card: { id: 'exploding-kittens-36', deck: 'exploding-kittens', face: null } }

  it('keeps the real id for the seat that received the card', () => {
    expect(maskHidden([drew], 's0', 7)).toEqual([drew])
  })

  it('gives every other seat and a watcher an id that names no card', () => {
    for (const seat of ['s1', 'watch']) {
      const [event] = maskHidden([drew], seat, 7) as (typeof drew)[]
      expect(event?.card.id).toBe('hidden-7-0')
      expect(event).toMatchObject({ type: 'Drew', seat: 's0', card: { deck: 'exploding-kittens', face: null } })
    }
  })

  it('leaves face-up cards and events without a card alone', () => {
    const events = [
      { type: 'DrewKitten', seat: 's0', card: { id: 'k1', deck: 'exploding-kittens', face: { title: 'kitten' } } },
      { type: 'Gave', from: 's0', to: 's1' },
      { type: 'Drew', seat: 's0', card: null },
    ]
    expect(maskHidden(events, 's1', 3)).toEqual(events)
  })
})
