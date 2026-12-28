import { describe, expect, test } from 'vitest'
import {
  formatLyricTime,
  formatTime,
  lyricsText,
  parseLyrics,
} from '../src/lyrics.ts'

const raw = [
  '{1:red}{2:#00f}',
  '[00:01.50]はじめ',
  '[00:03.00](1)右の列',
  '[00:04.25](0){2}左の青',
  '[00:05.00]',
  'ただの文',
].join('\n')

describe('歌詞', () => {
  test('列ごとに時刻の順に並べ、列の無い行はすべての列に入れ、色を決める', () => {
    expect(parseLyrics(raw, 10_000)).toStrictEqual([
      [
        { time: 0, text: '', color: '' },
        { time: 1500, text: 'はじめ', color: '' },
        { time: 4250, text: '左の青', color: '#00f' },
        { time: 5000, text: '', color: '' },
        { time: 10_000, text: '', color: '' },
      ],
      [
        { time: 0, text: '', color: '' },
        { time: 1500, text: 'はじめ', color: 'red' },
        { time: 3000, text: '右の列', color: 'red' },
        { time: 5000, text: '', color: 'red' },
        { time: 10_000, text: '', color: '' },
      ],
    ])
  })

  test('時刻の行が無ければ空', () => {
    expect(parseLyrics('ただの文\n', 1000)).toStrictEqual([])
  })

  test('検索の本文は印を除いた文だけ', () => {
    expect(lyricsText(raw)).toBe('はじめ\n右の列\n左の青\nただの文')
  })

  test('時刻の書き方', () => {
    expect(formatTime(65.5)).toBe('1:05')
    expect(formatTime(3725, true)).toBe('1:02:05.00')
    expect(formatLyricTime(65.25)).toBe('[01:05.25]')
  })
})
