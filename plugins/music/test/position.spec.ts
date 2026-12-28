import { describe, expect, test } from 'vitest'
import {
  isValidPosition,
  positionBetween,
  positionsBetween,
} from '../src/position.ts'

/** 決まった種から作る乱数 (失敗したときに同じ並びを再現する) */
function random(seed: number) {
  let state = seed
  return () => {
    state = (state * 1103515245 + 12345) % 2 ** 31
    return state / 2 ** 31
  }
}

describe('並びの位置', () => {
  test('間の位置は前後の間にあり、正しい形で、端にも作れる', () => {
    const cases: [string | null, string | null][] = [
      [null, null],
      [null, 'a'],
      ['a', null],
      ['a', 'b'],
      ['a', 'a1'],
      ['a0001', 'a001'],
      ['zz', null],
      [null, '01'],
      ['y', 'z'],
    ]
    for (const [before, after] of cases) {
      const middle = positionBetween(before, after)
      expect(isValidPosition(middle), `${before} ${after}`).toBe(true)
      if (before !== null) expect(before < middle).toBe(true)
      if (after !== null) expect(middle < after).toBe(true)
    }
  })

  test('同じ所に何度入れても、前後の間に並ぶ', () => {
    const next = random(1)
    let list = [positionBetween(null, null)]
    for (let i = 0; i < 2000; i++) {
      const at = Math.floor(next() * (list.length + 1))
      const position = positionBetween(list[at - 1] ?? null, list[at] ?? null)
      list = [...list.slice(0, at), position, ...list.slice(at)]
    }
    expect(list).toStrictEqual(list.toSorted())
    expect(new Set(list).size).toBe(list.length)
    expect(list.every(isValidPosition)).toBe(true)
  })

  test('まとめて作る位置は昇順で、件数の対数ほどの長さ', () => {
    const list = positionsBetween(null, null, 5000)
    expect(list).toStrictEqual(list.toSorted())
    expect(new Set(list).size).toBe(5000)
    expect(Math.max(...list.map((p) => p.length))).toBeLessThanOrEqual(4)
    const inner = positionsBetween('a', 'b', 100)
    expect(inner.every((p) => 'a' < p && p < 'b')).toBe(true)
  })

  test('正しくない位置と、前後の逆を断る', () => {
    for (const value of ['', 'a0', 'A', 'a-b', 'a'.repeat(1025)]) {
      expect(isValidPosition(value), value).toBe(false)
    }
    expect(() => positionBetween('b', 'a')).toThrow()
    expect(() => positionBetween('a', 'a')).toThrow()
    expect(() => positionBetween('a0', null)).toThrow()
  })
})
