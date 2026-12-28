import { describe, expect, test } from 'vitest'
import {
  firstStored,
  isPending,
  splitForFetch,
  type FetchStatus,
} from '../src/fetching.ts'

describe('曲の中身を取る判定', () => {
  test('頼んであって、まだそろっていない状態だけを、やめられるとする', () => {
    const pending: FetchStatus[] = [
      'queued',
      'fetching',
      'metered',
      'noHolder',
      'storageFull',
    ]
    for (const status of pending) {
      expect(isPending(status)).toBe(true)
    }
    expect(isPending('stored')).toBe(false)
    expect(isPending('notRequested')).toBe(false)
    expect(isPending(undefined)).toBe(false)
  })

  test('取る曲は手元に無く頼んでいない曲、やめる曲は頼んである曲。同じ曲は 1 つにする', () => {
    const states = new Map<string, FetchStatus>([
      ['a', 'stored'],
      ['b', 'notRequested'],
      ['c', 'fetching'],
      ['d', 'queued'],
    ])
    expect(
      splitForFetch(['a', 'b', 'c', 'd', 'b', 'e'], (id) => states.get(id))
    ).toEqual({ toFetch: ['b', 'e'], pending: ['c', 'd'] })
  })

  test('鳴らし始める曲は手元にある最初の曲。無ければ null', () => {
    const rows = ['a', 'b', 'c'].map((id) => ({ track: { id } }))
    expect(firstStored(rows, (id) => id !== 'a')?.track.id).toBe('b')
    expect(firstStored(rows, () => false)).toBe(null)
  })
})
