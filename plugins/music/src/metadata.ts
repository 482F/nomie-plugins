import { parseBlob, type IAudioMetadata } from 'music-metadata'
import type { TrackInput } from './definition.ts'
import { formatLyricTime } from './lyrics.ts'

/*
 * 音声のファイルから曲の情報を読む (画面の側。consume は中身を読まない)。music-metadata で読む。
 * 古い ID3 には、Shift_JIS のバイト列を ISO-8859-1 として書いたものがある。1 バイトの文字だけでできていて 0x80 以上を含む文字列は、
 * Shift_JIS として読み直し、読めたらそちらを使う (2026-12-27 に Chromium と Firefox で確かめた)
 */

/** 取り込む音声のファイルの拡張子 */
export const audioExtensions = [
  'mp3',
  'm4a',
  'aac',
  'ogg',
  'oga',
  'opus',
  'flac',
  'wav',
] as const

/** 名前の拡張子 (小文字。無ければ空文字列) */
export function extensionOf(name: string): string {
  const dot = name.lastIndexOf('.')
  return dot < 0 ? '' : name.slice(dot + 1).toLowerCase()
}

/** 名前から拡張子を除いたもの */
export function baseNameOf(name: string): string {
  const dot = name.lastIndexOf('.')
  return dot <= 0 ? name : name.slice(0, dot)
}

export function isAudioFile(name: string): boolean {
  return (audioExtensions as readonly string[]).includes(extensionOf(name))
}

const shiftJis = (() => {
  try {
    return new TextDecoder('shift_jis', { fatal: true })
  } catch {
    return null
  }
})()

/** Shift_JIS を ISO-8859-1 として読んだ文字列なら読み直す。そうでなければそのまま */
export function fixShiftJis(value: string): string {
  if (
    !shiftJis ||
    !/[\u0080-\u00ff]/.test(value) ||
    /[^\u0000-\u00ff]/.test(value)
  ) {
    return value
  }
  const bytes = Uint8Array.from(value, (c) => c.charCodeAt(0))
  try {
    return shiftJis.decode(bytes)
  } catch {
    return value
  }
}

const text = (value: string | undefined | null) =>
  value ? fixShiftJis(value).trim() : ''

const positiveInteger = (value: number | null | undefined) =>
  typeof value === 'number' && Number.isSafeInteger(value) && value > 0
    ? value
    : null

/** タグの歌詞を LRC のテキストにする。時刻つきの歌詞 (SYLT など) は時刻の行に、時刻の無い歌詞はそのまま */
function lyricsOf(metadata: IAudioMetadata): string {
  for (const tag of metadata.common.lyrics ?? []) {
    if (tag.syncText.length > 0) {
      return tag.syncText
        .map(
          ({ text: line, timestamp }) =>
            `${formatLyricTime((timestamp ?? 0) / 1000)}${text(line)}`
        )
        .join('\n')
    }
    if (tag.text) {
      return text(tag.text)
    }
  }
  return ''
}

/**
 * 曲の情報を読む。読めない項目は空文字列か null、曲名が無ければファイルの名前 (拡張子を除く)。
 * `lyrics` を渡せば (同じ名前の .lrc)、タグの歌詞より先に使う。読めないファイルは長さ 0 の曲として返す
 */
export async function readTrackInput(
  file: Blob & { name: string },
  lyrics: string | null
): Promise<TrackInput> {
  let metadata: IAudioMetadata | null = null
  try {
    metadata = await parseBlob(file, { duration: true, skipCovers: true })
  } catch {
    metadata = null
  }
  const common = metadata?.common
  const duration = metadata?.format.duration
  return {
    title: text(common?.title) || baseNameOf(file.name),
    artist: text(common?.artist),
    album: text(common?.album),
    albumArtist: text(common?.albumArtist),
    genre: (common?.genres ?? []).map(text).filter(Boolean).join(', '),
    year: positiveInteger(common?.year),
    trackNo: positiveInteger(common?.trackNumber),
    discNo: positiveInteger(common?.discNumber),
    duration:
      typeof duration === 'number' && Number.isFinite(duration)
        ? Math.round(duration * 1000)
        : 0,
    lyrics: lyrics ?? (metadata ? lyricsOf(metadata) : ''),
  }
}
