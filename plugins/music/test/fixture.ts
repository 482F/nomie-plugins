import { defineFixture } from '@nomie-test/convergence.ts'
import { musicPlugin, trackIdOf, type TrackInput } from '../src/definition.ts'
import * as table from '../src/table.ts'

/** テストの中身の番号 (書式だけ合わせた偽の番号) */
export const blob = (n: number) => `b1-${String(n).padStart(64, '0')}`

export const fileOf = (n: number, name = `song${n}.mp3`) => ({
  name,
  size: 1000 + n,
  lastModified: 1_700_000_000_000 + n,
  created: null,
  blob: blob(n),
})

export const trackOf = (title: string, extra: Partial<TrackInput> = {}) => ({
  title,
  artist: 'artist',
  album: 'album',
  albumArtist: '',
  genre: '',
  year: null,
  trackNo: null,
  discNo: null,
  duration: 180_000,
  lyrics: '',
  ...extra,
})

const playlist = table.playlists.columns.id.as('list-1')
const item = (id: string) => table.items.columns.id.as(id)

/**
 * 収束のテストの fixture。同じ中身を 2 つの端末で足す・同じ項目への並行な編集・別の項目への並行な編集 (両方残る)・
 * 評価 (人ごと)・プレイリストの作成と並行な改名・項目の並行な移動と消す・曲を消す (足していない人のファイルは消えない)、
 * 正しくない評価と位置の偽造 (allow が拒否する) を含む。逆順やランダムな順では、曲より先に編集・評価・項目が届き、waiting から applied になる
 */
export const musicFixture = defineFixture(
  { music: musicPlugin },
  async ({ a, b, sync, forge }) => {
    a.setUser('alice')
    b.setUser('bob')
    await a.plugins.music.operator.addTrack(fileOf(1), trackOf('one'))
    await b.plugins.music.operator.addTrack(
      fileOf(1, 'same.mp3'),
      trackOf('one again')
    )
    await b.plugins.music.operator.addTrack(fileOf(2), trackOf('two'))
    await sync()
    const one = trackIdOf(blob(1))
    const two = trackIdOf(blob(2))

    // 同じ項目への並行な編集と、別の項目への並行な編集
    await a.plugins.music.operator.editText(one, 'title', 'one by a')
    await b.plugins.music.operator.editText(one, 'title', 'one by b')
    await a.plugins.music.operator.editText(one, 'lyrics', '[00:01.00]la')
    await b.plugins.music.operator.editNumber(one, 'year', 2020)
    // 人ごとの評価と、同じ人の並行な評価
    await a.plugins.music.operator.rate(one, 5)
    await b.plugins.music.operator.rate(one, 2)
    await a.plugins.music.operator.createPlaylist(playlist, 'list', 'm')
    await a.plugins.music.operator.addItems(playlist, [
      { itemId: item('i1'), trackId: one, position: 'a' },
      { itemId: item('i2'), trackId: two, position: 'b' },
      { itemId: item('i3'), trackId: one, position: 'c' },
    ])
    await sync()

    await a.plugins.music.operator.editPlaylist(playlist, {
      name: 'by a',
      position: null,
      hidden: null,
    })
    await b.plugins.music.operator.editPlaylist(playlist, {
      name: 'by b',
      position: null,
      hidden: true,
    })
    await a.plugins.music.operator.moveItems([
      { itemId: item('i1'), position: 'd' },
    ])
    await b.plugins.music.operator.moveItems([
      { itemId: item('i1'), position: 'a5' },
    ])
    await b.plugins.music.operator.removeItems([item('i3')])
    // b が足していない曲 (足したのは a と b の両方) を消す。消した曲に a が並行に評価を付ける
    await b.plugins.music.operator.removeTrack(two)
    await a.plugins.music.operator.rate(two, 3)
    await sync()

    // allow が拒否する偽造
    await forge('mallory', [
      ...(await a.operation.music.rate(one, 1)).map((op) =>
        op.type === 'rate' ? { ...op, body: { ...op.body, rating: 9 } } : op
      ),
      ...(
        await a.operation.music.moveItems([
          { itemId: item('i2'), position: 'z' },
        ])
      ).map((op) => ({
        ...op,
        body: { items: [{ itemId: 'i2', position: 'a0' }] },
      })),
    ])
  }
)
