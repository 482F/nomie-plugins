import { parseQuery, toSearchTree, type WatchState } from '@nomie/ui-api'
import { computed, onScopeDispose, ref, shallowRef, watch, type Ref } from 'vue'
import {
  blobOf,
  maxRating,
  trackIdOf,
  type Playlist,
  type PlaylistItem,
} from './definition.ts'
import { firstStored, splitForFetch } from './fetching.ts'
import {
  collectDropped,
  importFiles,
  positionToMove,
  type DroppedFile,
  type ImportProgress,
} from './import.ts'
import { musicUi, type Blobs } from './music-ui.ts'
import { player, type QueueEntry } from './player.ts'
import { positionBetween, positionsBetween } from './position.ts'
import * as table from './table.ts'

/*
 * 音楽の画面の振る舞い (部品は描いて、ここの関数を呼ぶだけ)
 */

/** 曲の中身のこの端末での状態 (nomie の中身の口の状態。読めていなければ null) */
export type FetchState = Awaited<ReturnType<Blobs['states']>>[number] | null

/** 一覧の 1 行 (プレイリストの項目か、すべての曲の曲) */
export type Row = QueueEntry & {
  itemId: string | null
  rating: number
  fetch: FetchState
}

/** プレイリストを選ばない (すべての曲) ときのタブの ID */
export const allTracks = ''

const valueOf = <T>(state: WatchState<T>): T | null =>
  state.status === 'ready' ? state.value : null

export function useMusic() {
  const plugins = musicUi.usePlugins()
  const blobs = musicUi.useBlobs()
  const user = musicUi.useCurrentUser()
  const params = musicUi.useParams('player')
  const link = musicUi.useLink()

  /** 開いているプレイリストの ID (すべての曲なら空文字列) */
  const listId = computed(() => params.value.list)

  const library = musicUi.useWatch(
    () => user.value,
    async (p, current) => {
      const [tracks, playlists, ratings] = await Promise.all([
        p.music.core.listTracks(),
        p.music.core.listPlaylists(),
        p.music.core.getRatings(current),
      ])
      return { tracks, playlists, ratings }
    }
  )
  const items = musicUi.useWatch(
    () => listId.value,
    async (p, id) => (id === allTracks ? null : p.music.core.listItems(id))
  )

  const tracks = computed(
    () =>
      new Map(
        (valueOf(library.value)?.tracks ?? []).map((track) => [track.id, track])
      )
  )
  const ratings = computed(
    () =>
      new Map(
        (valueOf(library.value)?.ratings ?? []).map(({ trackId, rating }) => [
          trackId,
          rating,
        ])
      )
  )
  const playlists = computed<Playlist[]>(
    () => valueOf(library.value)?.playlists ?? []
  )
  const currentItems = computed<PlaylistItem[]>(
    () => valueOf(items.value) ?? []
  )
  const loading = computed(
    () =>
      library.value.status === 'loading' ||
      (listId.value !== allTracks && items.value.status === 'loading')
  )
  const error = computed(() =>
    library.value.status === 'error'
      ? library.value.error
      : items.value.status === 'error'
        ? items.value.error
        : null
  )

  // 曲の中身のこの端末での状態。曲の一覧が変わったら読み直し、中身の口の changed で変わった分を替える
  const fetchStates = shallowRef(new Map<string, FetchState>())
  let statesRead = 0
  watch(
    () => [...tracks.value.keys()],
    async (ids) => {
      const read = ++statesRead
      let states: FetchState[]
      try {
        states = await blobs.value.states(ids.map(blobOf))
      } catch {
        return
      }
      if (read === statesRead) {
        fetchStates.value = new Map(ids.map((id, i) => [id, states[i] ?? null]))
      }
    },
    { immediate: true }
  )
  const stopListening = (() => {
    try {
      return blobs.value.addEventListener('changed', ({ detail }) => {
        const next = new Map(fetchStates.value)
        for (const { blob, state } of detail.blobs) {
          const id = trackIdOf(blob)
          if (next.has(id)) {
            next.set(id, state)
          }
        }
        fetchStates.value = next
      })
    } catch {
      return null
    }
  })()
  onScopeDispose(() => stopListening?.abort())
  const isStored = (trackId: string) =>
    fetchStates.value.get(trackId)?.status === 'stored'
  player.setAvailability(isStored)

  /** 開いているリストの行 (検索の前) */
  const rows = computed<Row[]>(() => {
    const rating = (trackId: string) => ratings.value.get(trackId) ?? 0
    const fetch = (trackId: string) => fetchStates.value.get(trackId) ?? null
    if (listId.value === allTracks) {
      return [...tracks.value.values()].map((track) => ({
        key: track.id,
        itemId: null,
        track,
        rating: rating(track.id),
        fetch: fetch(track.id),
      }))
    }
    return currentItems.value.flatMap(({ id, trackId }) => {
      const track = tracks.value.get(trackId)
      return track
        ? [
            {
              key: id,
              itemId: id,
              track,
              rating: rating(trackId),
              fetch: fetch(trackId),
            },
          ]
        : []
    })
  })

  // 検索 (nomie の検索の文字列。曲の中から探し、開いているリストで絞る)
  const query = ref('')
  const matched = musicUi.useWatch(
    () => query.value.trim(),
    async (_p, text, { search }) => {
      if (text === '') {
        return null
      }
      const parsed = parseQuery(text)
      if (!parsed.succeeded) {
        return new Set<string>()
      }
      const { tree } = toSearchTree(parsed.query)
      const { records } = await search(
        {
          connection: 'and',
          children: [
            tree,
            {
              kind: 'index',
              name: 'searchable',
              query: 'type',
              args: [table.tracks.name],
            },
          ],
        },
        { limit: 100_000 }
      )
      return new Set(records.map(({ id }) => id))
    }
  )
  const visibleRows = computed(() => {
    const found = valueOf(matched.value)
    return found
      ? rows.value.filter(({ track }) => found.has(track.id))
      : rows.value
  })

  // 再生の列は、開いているリストの行 (検索で絞った行)。再生中のリストを開いている間だけ列を新しくする
  watch(
    [visibleRows, listId],
    ([visible, id]) => {
      if (player.state.source === id || player.state.current === null) {
        player.setQueue(id, visible)
      }
    },
    { immediate: true }
  )

  /**
   * 行を押して鳴らす。手元に無い曲は、この端末に取ることを頼んでから、取れたところで鳴らす
   * (押した曲は使う人が選んだので、飛ばさない。次へ進むときは、手元に無い曲を飛ばす)
   */
  function playRow(row: Row) {
    notice.value = null
    if (!isStored(row.track.id)) {
      void fetchTracks([row.track.id])
    }
    player.setQueue(listId.value, visibleRows.value)
    void player.play(row, blobs.value)
  }
  /** 再生の釦。止めた曲の続きか、手元にある最初の曲から。手元に 1 曲も無ければ鳴らさずに知らせる */
  function start() {
    notice.value = null
    if (player.state.current !== null) {
      void player.resume()
      return
    }
    const first = firstStored(visibleRows.value, isStored)
    if (first) {
      playRow(first)
    } else if (visibleRows.value.length > 0) {
      notice.value =
        'この端末に取得した曲がありません。曲かリストを選んで取得してください'
    }
  }
  /** 鳴らせないことなどの知らせ (無ければ null) */
  const notice = ref<string | null>(null)

  // プレイリスト
  const music = () => plugins.value.music
  const playlistId = (id: string) => table.playlists.columns.id.as(id)
  const itemId = (id: string) => table.items.columns.id.as(id)
  const trackId = (id: string) => table.tracks.columns.id.as(id)

  async function addPlaylist(): Promise<string> {
    const names = new Set(playlists.value.map(({ name }) => name))
    let n = 1
    while (names.has(`プレイリスト ${n}`)) n++
    const id = crypto.randomUUID()
    await music().operator.createPlaylist(
      playlistId(id),
      `プレイリスト ${n}`,
      positionBetween(playlists.value.at(-1)?.position ?? null, null)
    )
    return id
  }
  async function renamePlaylist(id: string, name: string) {
    await music().operator.editPlaylist(playlistId(id), {
      name,
      position: null,
      hidden: null,
    })
  }
  async function setPlaylistHidden(id: string, hidden: boolean) {
    await music().operator.editPlaylist(playlistId(id), {
      name: null,
      position: null,
      hidden,
    })
  }
  async function removePlaylist(id: string) {
    await music().operator.removePlaylist(playlistId(id))
  }

  /** 開いているプレイリストの項目を、並びの index 番目に移す */
  async function moveItem(id: string, index: number) {
    await music().operator.moveItems([
      {
        itemId: itemId(id),
        position: positionToMove(currentItems.value, id, index),
      },
    ])
  }
  async function removeItem(id: string) {
    await music().operator.removeItems([itemId(id)])
  }
  /** 曲をプレイリストの末尾に足す */
  async function addToPlaylist(id: string, track: string) {
    const target = await music().core.listItems(id)
    await music().operator.addItems(playlistId(id), [
      {
        itemId: itemId(crypto.randomUUID()),
        trackId: trackId(track),
        position: positionBetween(target.at(-1)?.position ?? null, null),
      },
    ])
  }
  /** 開いているプレイリストの並びを混ぜる (すべての項目に新しい位置を振る。並びは同期する) */
  async function shuffle() {
    const shuffled = [...currentItems.value]
    for (let i = shuffled.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1))
      ;[shuffled[i], shuffled[j]] = [shuffled[j]!, shuffled[i]!]
    }
    const positions = positionsBetween(null, null, shuffled.length)
    await music().operator.moveItems(
      shuffled.map(({ id }, i) => ({
        itemId: itemId(id),
        position: positions[i]!,
      }))
    )
  }

  const statusOf = (trackId: string) => fetchStates.value.get(trackId)?.status
  /**
   * 曲の中身をこの端末に取る (曲ごと・リストごと)。頼んだことは file プラグインの端末の部分が持ち (アプリを閉じると忘れる)、
   * 取れたら一覧の印が変わる。頼んで取るので、従量制の回線でも取る
   */
  async function fetchTracks(trackIds: readonly string[]) {
    const { toFetch } = splitForFetch(trackIds, statusOf)
    if (toFetch.length > 0) {
      await plugins.value.file.device.fetch(toFetch.map(blobOf), {
        allowMetered: true,
      })
    }
  }
  /** 頼んで、まだ取れていない曲を、取るのをやめる (取れたところまでは残る) */
  async function cancelTracks(trackIds: readonly string[]) {
    const { pending } = splitForFetch(trackIds, statusOf)
    if (pending.length > 0) {
      await plugins.value.file.device.cancel(pending.map(blobOf))
    }
  }
  /** 開いているリストのすべての曲 (検索で絞る前) */
  const listTrackIds = () => rows.value.map(({ track }) => track.id)
  /** 開いているリスト (検索で絞る前) で、頼んで、まだ取れていない曲の数 */
  const pendingInList = computed(
    () => splitForFetch(listTrackIds(), statusOf).pending.length
  )
  /** 開いているリスト (検索で絞る前) で、手元に無く、頼んでもいない曲の数 */
  const unfetchedInList = computed(
    () => splitForFetch(listTrackIds(), statusOf).toFetch.length
  )
  const fetchList = () => fetchTracks(listTrackIds())
  const cancelList = () => cancelTracks(listTrackIds())
  /** 開いているリスト (検索で絞った行) の、手元に無い曲の数 */
  const missing = computed(
    () => visibleRows.value.filter(({ track }) => !isStored(track.id)).length
  )

  async function rate(track: string, rating: number) {
    await music().operator.rate(
      trackId(track),
      Math.min(maxRating, Math.max(0, rating))
    )
  }

  // 取り込み
  const importing = shallowRef<ImportProgress | null>(null)
  async function importDropped(files: DroppedFile[]) {
    if (importing.value) {
      return
    }
    try {
      importing.value = { done: 0, total: 0, failed: [] }
      importing.value = await importFiles(files, {
        music: music(),
        blobs: blobs.value,
        playlistId: listId.value === allTracks ? null : listId.value,
        items: currentItems.value,
        onProgress: (progress) => {
          importing.value = progress
        },
      })
    } finally {
      const result = importing.value
      importing.value = null
      lastImport.value = result
    }
  }
  const lastImport: Ref<ImportProgress | null> = shallowRef(null)
  async function importTransfer(transfer: DataTransfer) {
    await importDropped(await collectDropped(transfer))
  }
  async function importPicked(files: File[]) {
    await importDropped(
      files
        .map((file) => ({ file, path: file.webkitRelativePath || file.name }))
        .sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0))
    )
  }

  // 曲の編集
  async function editText(
    track: string,
    field: Parameters<ReturnType<typeof music>['operator']['editText']>[1],
    value: string
  ) {
    await music().operator.editText(trackId(track), field, value)
  }
  async function editNumber(
    track: string,
    field: Parameters<ReturnType<typeof music>['operator']['editNumber']>[1],
    value: number | null
  ) {
    await music().operator.editNumber(trackId(track), field, value)
  }
  async function removeTrack(track: string) {
    if (player.state.track?.id === track) {
      player.stop()
    }
    await music().operator.removeTrack(trackId(track))
  }
  async function getLyrics(track: string) {
    return (await music().core.getLyrics(track)) ?? ''
  }

  /** プレイリストの画面へのリンク */
  const listLink = (id: string) =>
    link.screen(musicUi.target('player', { list: id }))

  return {
    listId,
    listLink,
    playlists,
    tracks,
    rows,
    visibleRows,
    loading,
    error,
    query,
    playRow,
    start,
    addPlaylist,
    renamePlaylist,
    setPlaylistHidden,
    removePlaylist,
    moveItem,
    removeItem,
    addToPlaylist,
    shuffle,
    rate,
    fetchTracks,
    cancelTracks,
    fetchList,
    cancelList,
    pendingInList,
    unfetchedInList,
    notice,
    missing,
    importing,
    lastImport,
    importTransfer,
    importPicked,
    editText,
    editNumber,
    removeTrack,
    getLyrics,
  }
}

export type Music = ReturnType<typeof useMusic>
