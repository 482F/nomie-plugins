import { createTableDef, type ExtractRecordType } from '@nomie/plugin-api'

/*
 * 音楽のプラグインの表。SQL の名前は `f482__` で始める (nomie の決まり)。
 * 値は項目ごとの後勝ちで、項目ごとに最後に書いた operation を `versions` に持つ (design.md の「データ」)
 */

/**
 * 曲。ID は中身の番号から決める (`trackIdOf`。同じ中身は 1 曲)。中身は file プラグインのファイル (`fileId`) が持つ。
 * 足す前に編集や評価が届くことは無い (どちらも曲が無ければ待つ) ので、行は `addTrack` で作る
 */
export const tracks = createTableDef(
  'f482__tracks',
  ({ string, integer, boolean }) => ({
    id: { type: string(), notNull: true },
    /** file プラグインのファイルの ID (持ち主をまたぐ外部キーにしない) */
    fileId: { type: string(), notNull: true },
    title: { type: string(), notNull: true },
    artist: { type: string(), notNull: true },
    album: { type: string(), notNull: true },
    albumArtist: { type: string(), notNull: true },
    genre: { type: string(), notNull: true },
    year: { type: integer() },
    trackNo: { type: integer() },
    discNo: { type: integer() },
    /** 長さ (ミリ秒) */
    duration: { type: integer(), notNull: true },
    /** 歌詞 (LRC のテキスト。lyrics.ts の書き方) */
    lyrics: { type: string(), notNull: true },
    removed: { type: boolean(), notNull: true },
    /** 最初に足した日時 (ミリ秒)。後勝ちで変えない (一覧の「足した順」に使う) */
    addedAt: { type: integer(), notNull: true },
  })
)
export type TrackRow = ExtractRecordType<typeof tracks.columns>

/** 評価。(曲, ユーザー) ごとに 0〜5 (0 は未評価)。ログインしていない人の評価は user を空文字列にする */
export const ratings = createTableDef(
  'f482__ratings',
  ({ string, integer }) => ({
    trackId: { notNull: true, references: tracks.columns.id },
    user: { type: string(), notNull: true },
    rating: { type: integer(), notNull: true },
    lamport: { type: integer(), notNull: true },
    operationId: { type: string(), notNull: true },
  }),
  { primaryKey: ['trackId', 'user'] }
)
export type RatingRow = ExtractRecordType<typeof ratings.columns>

/** プレイリスト。並びは `position` (分数の添字。position.ts) と ID の順 */
export const playlists = createTableDef(
  'f482__playlists',
  ({ string, boolean }) => ({
    id: { type: string(), notNull: true },
    name: { type: string(), notNull: true },
    position: { type: string(), notNull: true },
    hidden: { type: boolean(), notNull: true },
    removed: { type: boolean(), notNull: true },
  })
)
export type PlaylistRow = ExtractRecordType<typeof playlists.columns>

/** プレイリストの中の 1 項目。同じ曲を何度でも入れられる。並びは `position` と ID の順 */
export const items = createTableDef('f482__items', ({ string, boolean }) => ({
  id: { type: string(), notNull: true },
  playlistId: { notNull: true, references: playlists.columns.id },
  trackId: { notNull: true, references: tracks.columns.id },
  position: { type: string(), notNull: true },
  removed: { type: boolean(), notNull: true },
}))
// プレイリストごとの並び (一覧) に効く索引
items.setIndexes(
  items.columns.playlistId,
  items.columns.position,
  items.columns.id
)
export type ItemRow = ExtractRecordType<typeof items.columns>

/** 項目 (record の ID と項目の名前) ごとに、最後に適用した operation。後勝ちの比べに使う */
export const versions = createTableDef(
  'f482__versions',
  ({ string, integer }) => ({
    recordId: { type: string(), notNull: true },
    field: { type: string(), notNull: true },
    lamport: { type: integer(), notNull: true },
    operationId: { type: string(), notNull: true },
  }),
  { primaryKey: ['recordId', 'field'] }
)
