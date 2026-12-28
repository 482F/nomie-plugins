/*
 * 歌詞 (LRC)。元の mp3-player の書き方を引き継ぐ:
 * - `[mm:ss.xx]` で始まる行がその時刻の行。`(n)` で列 (並べて出す段)、`{n}` で色の番号を続けて書ける: `[00:12.34](1){2}本文`
 * - `{n:色}` で色の番号 (か列の番号) の色を決める (行のどこに書いてもよい)
 * - 列の無い時刻の行は、すべての列に入る
 */

const linePattern = /^\[(\d+):(\d+)\.(\d+)\](?:\((\d+)\))?(?:\{(\d+)\})?(.*)$/
const colorPattern = /\{(\d+):(.+?)\}/g

/** 表示する 1 行 */
export type LyricLine = {
  /** 始まる時刻 (ミリ秒) */
  time: number
  text: string
  color: string
}

/** 時刻の書き方 `[mm:ss.xx]` の時刻 (ミリ秒)。秒の下は 2 桁 (100 分の 1 秒) として読む */
function toMillis(minutes: string, seconds: string, fraction: string) {
  return (
    (Number(minutes) * 60 + Number(seconds)) * 1000 +
    Math.round(Number(`0.${fraction}`) * 1000)
  )
}

/**
 * 歌詞を、列ごとの行の並びにする。各列の先頭に 0 秒の空の行、末尾に曲の終わり (`duration` ミリ秒) の空の行を足す
 * (表示が、最初の行の前と最後の行の後の間を時間に合わせて空けるため)。時刻の行が無ければ空の配列
 */
export function parseLyrics(raw: string, duration: number): LyricLine[][] {
  type Row = { time: number; text: string; column?: string; color?: string }
  const rows: Row[] = []
  for (const line of raw.split(/\r?\n/)) {
    const match = linePattern.exec(line)
    if (!match) {
      continue
    }
    const [, minutes, seconds, fraction, column, color, text] = match
    rows.push({
      time: toMillis(minutes!, seconds!, fraction!),
      text: text!,
      ...(column !== undefined ? { column } : {}),
      ...(color !== undefined ? { color } : {}),
    })
  }
  if (rows.length === 0) {
    return []
  }
  const colors = new Map<string, string>()
  for (const [, index, color] of raw.matchAll(colorPattern)) {
    colors.set(index!, color!)
  }
  const columnKeys = [
    ...new Set(['0', ...rows.flatMap(({ column }) => column ?? [])]),
  ].sort((a, b) => Number(a) - Number(b))
  return columnKeys.map((key) => {
    const lines = rows
      .filter(({ column }) => column === undefined || column === key)
      .map(({ time, text, color }) => ({
        time,
        text,
        color:
          (color !== undefined ? colors.get(color) : undefined) ??
          colors.get(key) ??
          '',
      }))
      .sort((a, b) => a.time - b.time)
    return [
      { time: 0, text: '', color: '' },
      ...lines,
      { time: duration, text: '', color: '' },
    ]
  })
}

/** 検索の本文にする歌詞の文 (時刻・列・色の印と、色を決めるだけの行を除く) */
export function lyricsText(raw: string): string {
  return raw
    .split(/\r?\n/)
    .map((line) =>
      line
        .replace(/^\[\d+:\d+\.\d+\](\(\d+\))?(\{\d+\})?/, '')
        .replace(colorPattern, '')
        .trim()
    )
    .filter((line) => line !== '')
    .join('\n')
}

/** 秒を `m:ss` (時があれば `h:mm:ss`) にする。`withFraction` なら `.xx` (100 分の 1 秒) も付ける */
export function formatTime(seconds: number, withFraction = false): string {
  const pad = (value: number) => Math.floor(value).toString().padStart(2, '0')
  const total = Math.max(0, seconds)
  const hours = Math.floor(total / 3600)
  const minutes = Math.floor((total % 3600) / 60)
  const rest = `${hours ? `${hours}:${pad(minutes)}` : minutes}:${pad(total % 60)}`
  return withFraction ? `${rest}.${pad((total * 100) % 100)}` : rest
}

/** 歌詞の時刻の書き方 `[mm:ss.xx]` */
export function formatLyricTime(seconds: number): string {
  const pad = (value: number) => Math.floor(value).toString().padStart(2, '0')
  return `[${pad(seconds / 60)}:${pad(seconds % 60)}.${pad((seconds * 100) % 100)}]`
}
