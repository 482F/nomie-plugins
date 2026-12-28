import { positionBetween, positionsBetween } from './position.ts'
import { trackIdOf, type PlaylistItem } from './definition.ts'
import * as table from './table.ts'
import {
  baseNameOf,
  extensionOf,
  isAudioFile,
  readTrackInput,
} from './metadata.ts'
import type { Blobs, MusicFace } from './music-ui.ts'

/*
 * 落としたファイルとフォルダを取り込む (design.md の「取り込み」)。
 * 音声のファイルだけを取り込み、同じフォルダの同じ名前の .lrc を歌詞として読む。フォルダは中をたどる
 */

/** 落とした 1 つのファイルと、落とした所からのパス */
export type DroppedFile = { file: File; path: string }

/** フォルダの中身を読む (readEntries は一度に一部しか返さないので、空が返るまで読む) */
async function readDirectory(
  directory: FileSystemDirectoryEntry
): Promise<FileSystemEntry[]> {
  const reader = directory.createReader()
  const entries: FileSystemEntry[] = []
  for (;;) {
    const chunk = await new Promise<FileSystemEntry[]>((resolve, reject) =>
      reader.readEntries(resolve, reject)
    )
    if (chunk.length === 0) {
      return entries
    }
    entries.push(...chunk)
  }
}

async function collectEntry(
  entry: FileSystemEntry,
  out: DroppedFile[]
): Promise<void> {
  if (entry.isFile) {
    const file = await new Promise<File>((resolve, reject) =>
      (entry as FileSystemFileEntry).file(resolve, reject)
    )
    out.push({ file, path: entry.fullPath.replace(/^\//, '') })
  } else if (entry.isDirectory) {
    for (const child of await readDirectory(
      entry as FileSystemDirectoryEntry
    )) {
      await collectEntry(child, out)
    }
  }
}

/** 落としたものからファイルを集める (フォルダは中をたどる)。パスの順に並べる */
export async function collectDropped(
  transfer: DataTransfer
): Promise<DroppedFile[]> {
  const out: DroppedFile[] = []
  // items は await の後に読めなくなるので、先に entry を取り出す
  const entries = [...transfer.items]
    .map((item) => item.webkitGetAsEntry?.() ?? null)
    .filter((entry): entry is FileSystemEntry => entry !== null)
  if (entries.length > 0) {
    for (const entry of entries) {
      await collectEntry(entry, out)
    }
  } else {
    out.push(...[...transfer.files].map((file) => ({ file, path: file.name })))
  }
  return out.sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0))
}

/** 取り込む曲と、その歌詞のファイル (同じフォルダの同じ名前の .lrc) の組 */
export function pairLyrics(
  files: readonly DroppedFile[]
): { audio: DroppedFile; lyrics: DroppedFile | null }[] {
  const lyrics = new Map(
    files
      .filter(({ path }) => extensionOf(path) === 'lrc')
      .map((dropped) => [baseNameOf(dropped.path), dropped])
  )
  return files
    .filter(({ path }) => isAudioFile(path))
    .map((audio) => ({
      audio,
      lyrics: lyrics.get(baseNameOf(audio.path)) ?? null,
    }))
}

/** 取り込みの進み具合 */
export type ImportProgress = { done: number; total: number; failed: string[] }

/**
 * 取り込む。曲ごとに中身を入れて曲を足し (既にある曲は足さない)、プレイリスト (null なら足さない) の末尾にまとめて足す。
 * 1 曲の失敗は `failed` に名前を残して続ける
 */
export async function importFiles(
  files: readonly DroppedFile[],
  context: {
    music: MusicFace
    blobs: Blobs
    playlistId: string | null
    /** 今のプレイリストの項目 (末尾の位置を決める) */
    items: readonly PlaylistItem[]
    onProgress: (progress: ImportProgress) => void
    signal?: AbortSignal
  }
): Promise<ImportProgress> {
  const { music, blobs, playlistId, items, onProgress, signal } = context
  const pairs = pairLyrics(files)
  const progress: ImportProgress = { done: 0, total: pairs.length, failed: [] }
  onProgress({ ...progress })
  const trackIds: ReturnType<typeof trackIdOf>[] = []
  for (const { audio, lyrics } of pairs) {
    signal?.throwIfAborted()
    try {
      const { blob, size } = await blobs.import(audio.file, { signal })
      const trackId = trackIdOf(blob)
      if (!(await music.core.getTrack(trackId))) {
        const lyricsText = lyrics ? await lyrics.file.text() : null
        await music.operator.addTrack(
          {
            name: audio.file.name,
            size,
            lastModified: audio.file.lastModified,
            created: null,
            blob,
          },
          await readTrackInput(audio.file, lyricsText)
        )
      }
      trackIds.push(trackId)
    } catch (error) {
      signal?.throwIfAborted()
      console.error(`failed to import ${audio.path}`, error)
      progress.failed.push(audio.path)
    }
    progress.done++
    onProgress({ ...progress, failed: [...progress.failed] })
  }
  if (playlistId !== null && trackIds.length > 0) {
    const last = items.at(-1)?.position ?? null
    const positions = positionsBetween(last, null, trackIds.length)
    await music.operator.addItems(
      table.playlists.columns.id.as(playlistId),
      trackIds.map((trackId, i) => ({
        itemId: table.items.columns.id.as(crypto.randomUUID()),
        trackId,
        position: positions[i]!,
      }))
    )
  }
  return progress
}

/** 1 つの項目を、並びの i 番目 (0 始まり。今の位置を除いた並びでの番号) に移す位置 */
export function positionToMove(
  items: readonly PlaylistItem[],
  itemId: string,
  index: number
): string {
  const rest = items.filter(({ id }) => id !== itemId)
  const before = rest[index - 1]?.position ?? null
  // 同じ位置が重なっている (別の端末で同時に同じ間に入れた) ときは、前より大きい最初の位置の前に入れる
  const after =
    rest
      .slice(index)
      .find(({ position }) => before === null || before < position)?.position ??
    null
  return positionBetween(before, after)
}
