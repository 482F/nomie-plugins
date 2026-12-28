// @vitest-environment happy-dom
import { beforeEach, describe, expect, test, vi } from 'vitest'
import type { TrackSummary } from '../src/definition.ts'
import type { Blobs } from '../src/music-ui.ts'
import { player } from '../src/player.ts'

const blob = (n: number) => `b1-${String(n).padStart(64, '0')}`

const entry = (n: number) => {
  const track: TrackSummary = {
    id: `mt-${blob(n).slice(3)}`,
    fileId: `file-${n}`,
    title: `song ${n}`,
    artist: '',
    album: '',
    albumArtist: '',
    genre: '',
    year: null,
    trackNo: null,
    discNo: null,
    duration: 1000,
    addedAt: 0,
  }
  return { key: `item-${n}`, track }
}
const opened: string[] = []
const blobs = {
  open: async (id: string) => {
    opened.push(id)
    return new Blob([new Uint8Array(4)])
  },
} as unknown as Blobs

beforeEach(() => {
  opened.length = 0
  vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined)
  player.stop()
})

describe('再生器', () => {
  test('次へ・前へは、手元に無い曲を飛ばし、端から反対の端へ回る', async () => {
    const queue = [1, 2, 3, 4].map(entry)
    const stored = new Set([queue[0]!.track.id, queue[2]!.track.id])
    player.setAvailability((id) => stored.has(id))
    player.setQueue('list', queue)
    await player.play(queue[0]!, blobs)
    await player.skip(1)
    expect(player.state.current).toBe('item-3')
    await player.skip(1)
    expect(player.state.current).toBe('item-1')
    await player.skip(-1)
    expect(player.state.current).toBe('item-3')
    expect(opened).toStrictEqual([1, 3, 1, 3].map(blob))
  })

  test('手元にある曲が無ければ止める', async () => {
    const queue = [1, 2].map(entry)
    player.setAvailability(() => false)
    player.setQueue('list', queue)
    await player.play(queue[0]!, blobs)
    await player.skip(1)
    expect(player.state.current).toBeNull()
  })
})
