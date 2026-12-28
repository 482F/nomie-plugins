import {
  compareOperations,
  definePlugin,
  file,
  fileTable,
  searchable,
  text,
  WaitingError,
  type FileInput,
  type OperationMeta,
} from '@nomie/plugin-api'
import { lyricsText } from './lyrics.ts'
import { isValidPosition } from './position.ts'
import * as table from './table.ts'

/*
 * 音楽のプラグインの定義 (core と ui の両方の入口が import する)。設計は design.md。
 * - 値は項目ごとの後勝ち (lamport → ID)。項目ごとに最後に書いた operation を `versions` に持つ
 * - 曲・プレイリスト・項目は、消した印を立てるだけ (消した印も後勝ちで比べ、遅れて届いた古い operation で戻らない)
 * - 参照先 (曲・プレイリスト・項目) が未着なら WaitingError で待つ
 * body のスキーマを変えるときは、その type の version を上げる (test/format.spec.ts と format/f482.music.json)
 */

type TrackId = table.TrackRow['id']
type PlaylistId = table.PlaylistRow['id']
type ItemId = table.ItemRow['id']

const blobPrefix = 'b1-'
const trackPrefix = 'mt-'

/** 中身の番号から曲の ID を決める (同じ中身は同じ曲)。番号の書式は nomie の `b1-` と 64 桁の 16 進 */
export function trackIdOf(blob: string): TrackId {
  if (!/^b1-[0-9a-f]{64}$/.test(blob)) {
    throw new Error(`not a blob id: ${blob}`)
  }
  return table.tracks.columns.id.as(trackPrefix + blob.slice(blobPrefix.length))
}

/** 曲の ID から中身の番号 (`trackIdOf` の逆) */
export function blobOf(trackId: string): string {
  return blobPrefix + trackId.slice(trackPrefix.length)
}

/** 文字の項目 (`editText` で直せるもの) */
export const textFields = [
  'title',
  'artist',
  'album',
  'albumArtist',
  'genre',
  'lyrics',
] as const
export type TextField = (typeof textFields)[number]

/** 数の項目 (`editNumber` で直せるもの。無いことは null) */
export const numberFields = ['year', 'trackNo', 'discNo'] as const
export type NumberField = (typeof numberFields)[number]

/** 曲を足すときの情報 (画面がファイルから読む。読めなかった項目は空文字列か null) */
export type TrackInput = {
  title: string
  artist: string
  album: string
  albumArtist: string
  genre: string
  year: number | null
  trackNo: number | null
  discNo: number | null
  /** 長さ (ミリ秒) */
  duration: number
  lyrics: string
}

/** 一覧に出す曲 (歌詞は大きいので `getLyrics` で別に読む) */
export type TrackSummary = Omit<TrackInput, 'lyrics'> & {
  id: string
  fileId: string
  addedAt: number
}

/** プレイリスト */
export type Playlist = {
  id: string
  name: string
  position: string
  hidden: boolean
}

/** プレイリストの中の 1 項目 */
export type PlaylistItem = { id: string; trackId: string; position: string }

/** 評価の範囲 (0 は未評価) */
export const maxRating = 5
const isValidRating = (rating: number) =>
  Number.isInteger(rating) && 0 <= rating && rating <= maxRating

/** 長さの規則。0 以上の整数 (ミリ秒) */
const isValidDuration = (duration: number) =>
  Number.isSafeInteger(duration) && 0 <= duration

/** 検索の本文 (曲名・アーティスト・アルバム・アルバムアーティスト・ジャンル・歌詞の文) */
function searchText(track: table.TrackRow): string {
  return [
    track.title,
    track.artist,
    track.album,
    track.albumArtist,
    track.genre,
    lyricsText(track.lyrics),
  ]
    .filter((part) => part !== '')
    .join('\n')
}

function toSummary(row: table.TrackRow): TrackSummary {
  return {
    id: row.id,
    fileId: row.fileId,
    title: row.title,
    artist: row.artist,
    album: row.album,
    albumArtist: row.albumArtist,
    genre: row.genre,
    year: row.year,
    trackNo: row.trackNo,
    discNo: row.discNo,
    duration: row.duration,
    addedAt: row.addedAt,
  }
}

export const musicPlugin = definePlugin()
  .name('f482.music')
  .dependencies({ file })
  .indexes({ searchable, text })
  .table(table)
  .repository({
    read: ({ store }) => ({
      async fetchTrack(trackId: TrackId) {
        return await store.table(table.tracks)
          .select`WHERE id = ${trackId}`.then((r) => r[0])
      },
      async fetchTracks() {
        return await store.table(table.tracks)
          .select`WHERE removed = 0 ORDER BY added_at, id`
      },
      async fetchRating(trackId: TrackId, user: string) {
        return await store.table(table.ratings)
          .select`WHERE track_id = ${trackId} AND user = ${user}`.then(
          (r) => r[0]
        )
      },
      async fetchRatings(user: string) {
        return await store.table(table.ratings)
          .select`WHERE user = ${user} AND rating > 0`
      },
      async fetchPlaylist(playlistId: PlaylistId) {
        return await store.table(table.playlists)
          .select`WHERE id = ${playlistId}`.then((r) => r[0])
      },
      async fetchPlaylists() {
        return await store.table(table.playlists)
          .select`WHERE removed = 0 ORDER BY position, id`
      },
      async fetchItem(itemId: ItemId) {
        return await store.table(table.items).select`WHERE id = ${itemId}`.then(
          (r) => r[0]
        )
      },
      /** プレイリストの項目 (消した項目と、消した曲の項目を除く) */
      async fetchItems(playlistId: PlaylistId) {
        return await store.sql`
          SELECT i.id, i.track_id, i.position
          FROM f482__items AS i
          INNER JOIN f482__tracks AS t ON t.id = i.track_id
          WHERE i.playlist_id = ${playlistId} AND i.removed = 0 AND t.removed = 0
          ORDER BY i.position, i.id
        `.fetch<PlaylistItem>()
      },
      async fetchVersion(recordId: string, field: string) {
        return await store.table(table.versions)
          .select`WHERE record_id = ${recordId} AND field = ${field}`.then(
          (r) => r[0]
        )
      },
    }),
    write: ({ store, read }) => ({
      saveTrack: (row: table.TrackRow) =>
        store.table(table.tracks).saveAll([row]),
      saveRating: (row: table.RatingRow) =>
        store.table(table.ratings).saveAll([row]),
      savePlaylist: (row: table.PlaylistRow) =>
        store.table(table.playlists).saveAll([row]),
      saveItem: (row: table.ItemRow) => store.table(table.items).saveAll([row]),
      /**
       * 項目 (record, field) に operation を書いてよいか (その項目に適用済みのものより後か) を判定し、よければ版を記録して true。
       * 同じ operation (再試行や作り直し) と、前の operation では false
       */
      async claim(
        meta: Pick<OperationMeta, 'id' | 'lamport'>,
        recordId: string,
        field: string
      ) {
        const current = await read.fetchVersion(recordId, field)
        if (
          current &&
          compareOperations(meta, {
            lamport: current.lamport,
            id: current.operationId,
          }) <= 0
        ) {
          return false
        }
        await store.table(table.versions).saveAll([
          {
            recordId,
            field,
            lamport: meta.lamport,
            operationId: meta.id,
          },
        ])
        return true
      },
    }),
  })
  .schema(
    ({ string, integer, boolean, nullable, literal, array, object, ref }) => ({
      addTrack: {
        version: 1,
        body: {
          trackId: ref(table.tracks.columns.id),
          fileId: string(),
          title: string(),
          artist: string(),
          album: string(),
          albumArtist: string(),
          genre: string(),
          year: nullable(integer()),
          trackNo: nullable(integer()),
          discNo: nullable(integer()),
          duration: integer(),
          lyrics: string(),
        },
      },
      editText: {
        version: 1,
        body: {
          trackId: ref(table.tracks.columns.id),
          field: literal(...textFields),
          value: string(),
        },
      },
      editNumber: {
        version: 1,
        body: {
          trackId: ref(table.tracks.columns.id),
          field: literal(...numberFields),
          value: nullable(integer()),
        },
      },
      removeTrack: {
        version: 1,
        body: { trackId: ref(table.tracks.columns.id) },
      },
      rate: {
        version: 1,
        body: { trackId: ref(table.tracks.columns.id), rating: integer() },
      },
      createPlaylist: {
        version: 1,
        body: {
          playlistId: ref(table.playlists.columns.id),
          name: string(),
          position: string(),
        },
      },
      editPlaylist: {
        version: 1,
        body: {
          playlistId: ref(table.playlists.columns.id),
          name: nullable(string()),
          position: nullable(string()),
          hidden: nullable(boolean()),
        },
      },
      removePlaylist: {
        version: 1,
        body: { playlistId: ref(table.playlists.columns.id) },
      },
      addItems: {
        version: 1,
        body: {
          playlistId: ref(table.playlists.columns.id),
          items: array(
            object({
              itemId: ref(table.items.columns.id),
              trackId: ref(table.tracks.columns.id),
              position: string(),
            })
          ),
        },
      },
      moveItems: {
        version: 1,
        body: {
          items: array(
            object({
              itemId: ref(table.items.columns.id),
              position: string(),
            })
          ),
        },
      },
      removeItems: {
        version: 1,
        body: { itemIds: array(ref(table.items.columns.id)) },
      },
    })
  )
  .consumer(({ repo, derived }) => {
    const arrivedTrack = async (trackId: TrackId) => {
      const track = await repo.fetchTrack(trackId)
      if (!track) {
        throw new WaitingError(`track ${trackId} has not arrived`)
      }
      return track
    }
    const arrivedPlaylist = async (playlistId: PlaylistId) => {
      const playlist = await repo.fetchPlaylist(playlistId)
      if (!playlist) {
        throw new WaitingError(`playlist ${playlistId} has not arrived`)
      }
      return playlist
    }
    const arrivedItem = async (itemId: ItemId) => {
      const item = await repo.fetchItem(itemId)
      if (!item) {
        throw new WaitingError(`item ${itemId} has not arrived`)
      }
      return item
    }
    /** 曲の行を書き、検索の索引を今の行に合わせる (消した曲は索引から外す) */
    const saveTrack = async (row: table.TrackRow) => {
      await repo.saveTrack(row)
      if (row.removed) {
        await derived.searchable.remove(row.id)
        await derived.text.remove(row.id)
      } else {
        await derived.searchable.put(table.tracks, row.id, {
          createdAt: row.addedAt,
        })
        await derived.text.put(row.id, searchText(row))
      }
    }
    return {
      async addTrack(meta, { trackId, ...fields }) {
        const existing = await repo.fetchTrack(trackId)
        const row: table.TrackRow = existing
          ? // 足した日時は、届く順によらないように最も前の add の時刻
            { ...existing, addedAt: Math.min(existing.addedAt, meta.time) }
          : { id: trackId, ...fields, removed: false, addedAt: meta.time }
        for (const [field, value] of Object.entries({
          ...fields,
          removed: false,
        })) {
          if (await repo.claim(meta, trackId, field)) {
            Object.assign(row, { [field]: value })
          }
        }
        await saveTrack(row)
      },
      async editText(meta, { trackId, field, value }) {
        const track = await arrivedTrack(trackId)
        if (await repo.claim(meta, trackId, field)) {
          await saveTrack({ ...track, [field]: value })
        }
      },
      async editNumber(meta, { trackId, field, value }) {
        const track = await arrivedTrack(trackId)
        if (await repo.claim(meta, trackId, field)) {
          await saveTrack({ ...track, [field]: value })
        }
      },
      async removeTrack(meta, { trackId }) {
        const track = await arrivedTrack(trackId)
        if (await repo.claim(meta, trackId, 'removed')) {
          await saveTrack({ ...track, removed: true })
        }
      },
      async rate(meta, { trackId, rating }) {
        await arrivedTrack(trackId)
        const user = meta.user ?? ''
        const current = await repo.fetchRating(trackId, user)
        if (
          current &&
          compareOperations(meta, {
            lamport: current.lamport,
            id: current.operationId,
          }) <= 0
        ) {
          return
        }
        await repo.saveRating({
          trackId,
          user,
          rating,
          lamport: meta.lamport,
          operationId: meta.id,
        })
      },
      async createPlaylist(meta, { playlistId, name, position }) {
        const row: table.PlaylistRow = (await repo.fetchPlaylist(
          playlistId
        )) ?? {
          id: playlistId,
          name,
          position,
          hidden: false,
          removed: false,
        }
        for (const [field, value] of Object.entries({
          name,
          position,
          hidden: false,
          removed: false,
        })) {
          if (await repo.claim(meta, playlistId, field)) {
            Object.assign(row, { [field]: value })
          }
        }
        await repo.savePlaylist(row)
      },
      async editPlaylist(meta, { playlistId, ...fields }) {
        const row = { ...(await arrivedPlaylist(playlistId)) }
        for (const [field, value] of Object.entries(fields)) {
          if (value !== null && (await repo.claim(meta, playlistId, field))) {
            Object.assign(row, { [field]: value })
          }
        }
        await repo.savePlaylist(row)
      },
      async removePlaylist(meta, { playlistId }) {
        const row = await arrivedPlaylist(playlistId)
        if (await repo.claim(meta, playlistId, 'removed')) {
          await repo.savePlaylist({ ...row, removed: true })
        }
      },
      async addItems(meta, { playlistId, items }) {
        await arrivedPlaylist(playlistId)
        for (const { trackId } of items) {
          await arrivedTrack(trackId)
        }
        for (const { itemId, trackId, position } of items) {
          const row: table.ItemRow = (await repo.fetchItem(itemId)) ?? {
            id: itemId,
            playlistId,
            trackId,
            position,
            removed: false,
          }
          for (const [field, value] of Object.entries({
            position,
            removed: false,
          })) {
            if (await repo.claim(meta, itemId, field)) {
              Object.assign(row, { [field]: value })
            }
          }
          await repo.saveItem(row)
        }
      },
      async moveItems(meta, { items }) {
        const rows = []
        for (const { itemId } of items) {
          rows.push(await arrivedItem(itemId))
        }
        for (const [i, { itemId, position }] of items.entries()) {
          if (await repo.claim(meta, itemId, 'position')) {
            await repo.saveItem({ ...rows[i]!, position })
          }
        }
      },
      async removeItems(meta, { itemIds }) {
        const rows = []
        for (const itemId of itemIds) {
          rows.push(await arrivedItem(itemId))
        }
        for (const row of rows) {
          if (await repo.claim(meta, row.id, 'removed')) {
            await repo.saveItem({ ...row, removed: true })
          }
        }
      },
    }
  })
  .allow(() => ({
    addTrack: (_, { duration, year, trackNo, discNo }) =>
      isValidDuration(duration) &&
      [year, trackNo, discNo].every(
        (value) => value === null || Number.isSafeInteger(value)
      ),
    editNumber: (_, { value }) => value === null || Number.isSafeInteger(value),
    rate: (_, { rating }) => isValidRating(rating),
    createPlaylist: (_, { position }) => isValidPosition(position),
    editPlaylist: (_, { position }) =>
      position === null || isValidPosition(position),
    addItems: (_, { items }) =>
      items.every(({ position }) => isValidPosition(position)),
    moveItems: (_, { items }) =>
      items.every(({ position }) => isValidPosition(position)),
  }))
  .operation(({ repo, plugins }) => ({
    /**
     * 曲を足す。中身は先にワークスペースの中身の口で入れて番号を得る (`file.blob`)。曲の ID は番号から決まり、
     * 同じ operator で file のファイルを足す (file の `add`)。既にある曲を足し直すと、曲の情報を上書きし、消した曲なら戻る
     */
    async addTrack(file: FileInput, track: TrackInput) {
      if (!isValidDuration(track.duration)) {
        throw new Error(`invalid duration: ${track.duration}`)
      }
      const fileId = fileTable.files.columns.id.as(crypto.randomUUID())
      return [
        { trackId: trackIdOf(file.blob), fileId, ...track },
        ...(await plugins.file.operation.add(file, null, fileId)),
      ]
    },
    /** 曲の文字の項目を 1 つ直す */
    editText: (trackId: TrackId, field: TextField, value: string) => [
      { trackId, field, value },
    ],
    /** 曲の数の項目を 1 つ直す (null で消す) */
    editNumber: (
      trackId: TrackId,
      field: NumberField,
      value: number | null
    ) => [{ trackId, field, value }],
    /** 曲を消し、そのファイルも消す (ファイルを消せるのは足した人だけ。ほかの人が足したファイルは残る) */
    async removeTrack(trackId: TrackId) {
      const track = await repo.fetchTrack(trackId)
      return [
        { trackId },
        ...(track
          ? await plugins.file.operation.remove(
              fileTable.files.columns.id.as(track.fileId)
            )
          : []),
      ]
    },
    /** 曲に評価を付ける (0〜5。0 で外す)。評価はユーザーごと */
    rate(trackId: TrackId, rating: number) {
      if (!isValidRating(rating)) {
        throw new Error(`invalid rating: ${rating}`)
      }
      return [{ trackId, rating }]
    },
    /** プレイリストを作る。ID は画面が作って渡す (作った直後に開くため) */
    createPlaylist(playlistId: PlaylistId, name: string, position: string) {
      if (!isValidPosition(position)) {
        throw new Error(`invalid position: ${position}`)
      }
      return [{ playlistId, name, position }]
    },
    /** プレイリストの名前・位置・隠す印を変える (null の項目は変えない) */
    editPlaylist(
      playlistId: PlaylistId,
      changes: {
        name: string | null
        position: string | null
        hidden: boolean | null
      }
    ) {
      if (changes.position !== null && !isValidPosition(changes.position)) {
        throw new Error(`invalid position: ${changes.position}`)
      }
      return [{ playlistId, ...changes }]
    },
    removePlaylist: (playlistId: PlaylistId) => [{ playlistId }],
    /** プレイリストに項目を足す。項目の ID と位置は画面が作る */
    addItems(
      playlistId: PlaylistId,
      items: { itemId: ItemId; trackId: TrackId; position: string }[]
    ) {
      for (const { position } of items) {
        if (!isValidPosition(position)) {
          throw new Error(`invalid position: ${position}`)
        }
      }
      return [{ playlistId, items }]
    },
    /** 項目の位置を変える (並べ替え・シャッフル) */
    moveItems(items: { itemId: ItemId; position: string }[]) {
      for (const { position } of items) {
        if (!isValidPosition(position)) {
          throw new Error(`invalid position: ${position}`)
        }
      }
      return [{ items }]
    },
    removeItems: (itemIds: ItemId[]) => [{ itemIds }],
  }))
  .core(({ repo }) => ({
    /** 消していない曲 (足した順) */
    async listTracks(): Promise<TrackSummary[]> {
      return (await repo.fetchTracks()).map(toSummary)
    },
    /** 曲。消した曲と無い曲は null */
    async getTrack(trackId: string): Promise<TrackSummary | null> {
      const row = await repo.fetchTrack(table.tracks.columns.id.as(trackId))
      return row && !row.removed ? toSummary(row) : null
    },
    /** 曲の歌詞 (LRC のテキスト)。無い曲は null */
    async getLyrics(trackId: string): Promise<string | null> {
      const row = await repo.fetchTrack(table.tracks.columns.id.as(trackId))
      return row ? row.lyrics : null
    },
    /** ユーザー (ログインしていなければ null) の評価 (付けたものだけ) */
    async getRatings(
      user: string | null
    ): Promise<{ trackId: string; rating: number }[]> {
      return (await repo.fetchRatings(user ?? '')).map(
        ({ trackId, rating }) => ({ trackId, rating })
      )
    },
    /** 消していないプレイリスト (並びの順。隠したものも含む) */
    async listPlaylists(): Promise<Playlist[]> {
      return (await repo.fetchPlaylists()).map(
        ({ id, name, position, hidden }) => ({ id, name, position, hidden })
      )
    },
    /** プレイリストの項目 (並びの順。消した項目と消した曲の項目を除く) */
    async listItems(playlistId: string): Promise<PlaylistItem[]> {
      return await repo.fetchItems(table.playlists.columns.id.as(playlistId))
    },
  }))
  .define()
