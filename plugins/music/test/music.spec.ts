import { fileTable } from '@nomie/plugin-api'
import { builtinPluginDefs } from '@nomie/client-core/plugin/builtin/index.ts'
import { admitUserPlugins } from '@nomie/client-core/user-plugin/admit.ts'
import { parseManifest } from '@nomie/client-core/user-plugin/manifest.ts'
import { checkConvergence, describeViolation } from '@nomie-test/convergence.ts'
import { setupTerminal } from '@nomie-test/terminal.ts'
import { describe, expect, test } from 'vitest'
import { manifestText } from '../nomie-manifest.ts'
import * as core from '../src/core.ts'
import { blobOf, musicPlugin, trackIdOf } from '../src/definition.ts'
import * as table from '../src/table.ts'
import { blob, fileOf, musicFixture, trackOf } from './fixture.ts'

const builtins = Object.values(builtinPluginDefs)

async function openMusic() {
  const setup = await setupTerminal({ plugins: [...builtins, musicPlugin] })
  const { handle, plugins } = await setup.terminal.openLocal('try', {
    music: musicPlugin,
  })
  await handle.login('alice', 'Alice')
  return { handle, music: plugins.music }
}

const searchText = async (
  handle: Awaited<ReturnType<typeof openMusic>>['handle'],
  word: string
) =>
  (
    await handle.search(
      {
        connection: 'and',
        children: [
          { kind: 'index', name: 'text', query: 'contains', args: [word] },
          {
            kind: 'index',
            name: 'searchable',
            query: 'type',
            args: ['f482__tracks'],
          },
        ],
      },
      { limit: 10 }
    )
  ).records.map(({ id }) => id)

describe('音楽', () => {
  test('曲を足すとファイルも足し、同じ中身は 1 曲にまとまる', async () => {
    const { handle, music } = await openMusic()
    const files = handle.select({ file: builtinPluginDefs.file })!.plugins.file
    await music.operator.addTrack(fileOf(1), trackOf('one'))
    await music.operator.addTrack(fileOf(1, 'copy.mp3'), trackOf('one again'))
    const tracks = await music.core.listTracks()
    expect(tracks.map(({ id, title }) => [id, title])).toStrictEqual([
      [trackIdOf(blob(1)), 'one again'],
    ])
    expect(blobOf(tracks[0]!.id)).toBe(blob(1))
    const added = await files.core.getFile(
      fileTable.files.columns.id.as(tracks[0]!.fileId)
    )
    expect(added).toMatchObject({ name: 'copy.mp3', blob: blob(1) })
  })

  test('曲名・アーティスト・アルバム・ジャンル・歌詞の文で検索でき、直すと検索も変わり、消すと出ない', async () => {
    const { handle, music } = await openMusic()
    await music.operator.addTrack(
      fileOf(1),
      trackOf('夜明けの歌', {
        artist: 'ナン',
        genre: 'ポップ',
        lyrics: '[00:01.00]ひかりのなか\n[00:02.00](1){1}こだま',
      })
    )
    await music.operator.addTrack(fileOf(2), trackOf('other'))
    const id = trackIdOf(blob(1))
    for (const word of ['夜明け', 'ナン', 'ポップ', 'ひかり', 'こだま']) {
      expect(await searchText(handle, word), word).toStrictEqual([id])
    }
    expect(await searchText(handle, '00:01')).toStrictEqual([])
    await music.operator.editText(id, 'artist', 'someone')
    expect(await searchText(handle, 'ナン')).toStrictEqual([])
    expect(await searchText(handle, 'someone')).toStrictEqual([id])
    await music.operator.removeTrack(id)
    expect(await searchText(handle, '夜明け')).toStrictEqual([])
    expect(await music.core.getTrack(id)).toBeNull()
  })

  test('評価はユーザーごと', async () => {
    const { handle, music } = await openMusic()
    await music.operator.addTrack(fileOf(1), trackOf('one'))
    const id = trackIdOf(blob(1))
    await music.operator.rate(id, 4)
    await handle.login('bob', 'Bob')
    await music.operator.rate(id, 1)
    expect(await music.core.getRatings('alice')).toStrictEqual([
      { trackId: id, rating: 4 },
    ])
    expect(await music.core.getRatings('bob')).toStrictEqual([
      { trackId: id, rating: 1 },
    ])
    await expect(music.operator.rate(id, 6)).rejects.toThrow('invalid rating')
  })

  test('プレイリストは同じ曲を何度でも持ち、位置の順に並び、消した曲の項目は出ない', async () => {
    const { music } = await openMusic()
    await music.operator.addTrack(fileOf(1), trackOf('one'))
    await music.operator.addTrack(fileOf(2), trackOf('two'))
    const [one, two] = [trackIdOf(blob(1)), trackIdOf(blob(2))]
    const list = table.playlists.columns.id.as('list')
    const item = (id: string) => table.items.columns.id.as(id)
    await music.operator.createPlaylist(list, 'list', 'm')
    await music.operator.addItems(list, [
      { itemId: item('x'), trackId: one, position: 'b' },
      { itemId: item('y'), trackId: two, position: 'c' },
      { itemId: item('z'), trackId: one, position: 'a' },
    ])
    const order = async () =>
      (await music.core.listItems(list)).map(({ id }) => id)
    expect(await order()).toStrictEqual(['z', 'x', 'y'])
    await music.operator.moveItems([{ itemId: item('y'), position: '5' }])
    expect(await order()).toStrictEqual(['y', 'z', 'x'])
    await music.operator.removeTrack(one)
    expect(await order()).toStrictEqual(['y'])
    await music.operator.removeItems([item('y')])
    expect(await order()).toStrictEqual([])
    expect(await music.core.listPlaylists()).toStrictEqual([
      { id: 'list', name: 'list', position: 'm', hidden: false },
    ])
  })

  test('収束する (届く順・作り直し・replay によらない)', async () => {
    const violations = await checkConvergence('f482.music', musicFixture)
    expect(violations.map(describeViolation)).toStrictEqual([])
  })

  test('nomie が写しを取り込むときの照らし合わせを通る', async () => {
    const manifest = parseManifest(JSON.parse(manifestText()))
    const { results } = admitUserPlugins(builtins, [
      { name: manifest.name, manifest, module: core },
    ])
    expect(results.get(manifest.name)).toStrictEqual({ status: 'admitted' })
  })
})
