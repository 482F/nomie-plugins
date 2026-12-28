<script setup lang="ts">
/**
 * 曲の一覧。ダブルクリックで鳴らす。プレイリストなら、行を引きずって並べ替え、中クリックで外す。
 * ファイルかフォルダを落とすと取り込む。行のメニューから、曲の情報を直す・ほかのプレイリストに足す・外す・曲を消す。
 * この端末に無い曲は、雲の印を押すか、メニューから取得する (頼んだ曲は、メニューから取得をやめられる)
 */
import { UiButton, UiIcon, UiMenu, UiRating } from '@nomie/ui-api'
import { mdiCloudDownloadOutline, mdiDotsVertical, mdiPlay } from '@mdi/js'
import { ref } from 'vue'
import type { Playlist } from './definition.ts'
import { isPending } from './fetching.ts'
import { formatTime } from './lyrics.ts'
import { player } from './player.ts'
import type { Row } from './use-music.ts'

const props = defineProps<{
  rows: readonly Row[]
  /** プレイリストを開いていれば true (並べ替えと外すができる) */
  isPlaylist: boolean
  /** 検索で絞っていれば true (並べ替えをしない) */
  filtered: boolean
  playlists: readonly Playlist[]
  currentList: string
}>()
const emit = defineEmits<{
  play: [row: Row]
  rate: [trackId: string, rating: number]
  move: [itemId: string, index: number]
  remove: [itemId: string]
  edit: [trackId: string]
  addTo: [playlistId: string, trackId: string]
  removeTrack: [trackId: string]
  fetch: [trackId: string]
  cancelFetch: [trackId: string]
  drop: [transfer: DataTransfer]
}>()

const itemType = 'application/x-f482-music-item'
const dragging = ref<string | null>(null)
const over = ref<number | null>(null)
const canSort = () => props.isPlaylist && !props.filtered

function onDragStart(event: DragEvent, row: Row) {
  if (!canSort() || !row.itemId || !event.dataTransfer) {
    return
  }
  dragging.value = row.itemId
  event.dataTransfer.setData(itemType, row.itemId)
  event.dataTransfer.effectAllowed = 'move'
}
function onDragOver(event: DragEvent, index: number) {
  const types = event.dataTransfer?.types ?? []
  if (types.includes(itemType) || types.includes('Files')) {
    event.preventDefault()
    over.value = index
  }
}
function onDrop(event: DragEvent, index: number) {
  event.preventDefault()
  over.value = null
  const transfer = event.dataTransfer
  if (!transfer) {
    return
  }
  const itemId = transfer.getData(itemType)
  if (itemId) {
    const from = props.rows.findIndex((row) => row.itemId === itemId)
    // 自分より下に落としたら、自分を除いた並びでは 1 つ前になる
    emit('move', itemId, from < index ? index - 1 : index)
  } else if (transfer.types.includes('Files')) {
    emit('drop', transfer)
  }
  dragging.value = null
}
/** 中身の状態の短い文言 (手元にあれば空) */
function fetchLabel(row: Row): string {
  const state = row.fetch
  switch (state?.status) {
    case undefined:
    case 'stored':
      return ''
    case 'fetching':
      return `取得中 ${state.size ? Math.floor((state.received / state.size) * 100) : 0}%`
    case 'queued':
      return '取得待ち'
    case 'metered':
      return '従量制のため待ち'
    case 'noHolder':
      return '渡せる端末がいない'
    case 'storageFull':
      return '容量が足りない'
    case 'notRequested':
      return '未取得'
  }
}

function onAuxClick(event: MouseEvent, row: Row) {
  if (event.button === 1 && row.itemId && props.isPlaylist) {
    event.preventDefault()
    emit('remove', row.itemId)
  }
}
</script>

<template>
  <div
    class="music-tracks"
    role="list"
    aria-label="曲"
    @dragover="(e) => onDragOver(e, rows.length)"
    @drop="(e) => onDrop(e, rows.length)"
  >
    <p v-if="rows.length === 0" class="music-tracks__empty">
      {{
        filtered
          ? '見つかりませんでした'
          : 'mp3 のファイルかフォルダをここに落とすと取り込みます'
      }}
    </p>
    <div
      v-for="(row, index) of rows"
      :key="row.key"
      class="music-tracks__row"
      :class="{
        'music-tracks__row--current': player.state.current === row.key,
        'music-tracks__row--over': over === index,
        'music-tracks__row--dragging':
          dragging !== null && dragging === row.itemId,
      }"
      role="listitem"
      :aria-label="row.track.title"
      :draggable="canSort()"
      @dragstart="(e) => onDragStart(e, row)"
      @dragend="dragging = over = null"
      @dragover.stop="(e) => onDragOver(e, index)"
      @drop.stop="(e) => onDrop(e, index)"
      @dblclick="emit('play', row)"
      @auxclick="(e) => onAuxClick(e, row)"
      @mousedown.middle.prevent
    >
      <span class="music-tracks__mark">
        <UiIcon
          v-if="player.state.current === row.key"
          :path="mdiPlay"
          size="S"
        />
      </span>
      <span class="music-tracks__title" :title="row.track.title">
        {{ row.track.title }}
        <span v-if="row.track.artist" class="music-tracks__artist">
          {{ row.track.artist }}</span
        >
      </span>
      <span
        v-if="fetchLabel(row)"
        class="music-tracks__fetch"
        :title="fetchLabel(row)"
      >
        <UiButton
          v-if="row.fetch?.status === 'notRequested'"
          icon
          size="S"
          variant="borderless"
          class="music-tracks__fetch-button"
          aria-label="この端末に取得する"
          @click="emit('fetch', row.track.id)"
        >
          <UiIcon :path="mdiCloudDownloadOutline" size="S" />
        </UiButton>
        <template v-else>{{ fetchLabel(row) }}</template>
      </span>
      <span class="music-tracks__length">{{
        formatTime(row.track.duration / 1000)
      }}</span>
      <UiRating
        :label="`${row.track.title} の評価`"
        :model-value="row.rating"
        size="14px"
        @update:model-value="(v: number) => emit('rate', row.track.id, v)"
      />
      <UiMenu>
        <template #activator="{ menuBaseEl, open }">
          <UiButton
            :ref="menuBaseEl"
            icon
            size="S"
            variant="borderless"
            :aria-label="`${row.track.title} の操作`"
            @click="open"
          >
            <UiIcon :path="mdiDotsVertical" size="S" />
          </UiButton>
        </template>
        <template #menu="{ close }">
          <div class="music-tracks__menu">
            <UiButton variant="borderless" @click="(close(), emit('play', row))"
              >再生する</UiButton
            >
            <UiButton
              v-if="row.fetch?.status === 'notRequested'"
              variant="borderless"
              @click="(close(), emit('fetch', row.track.id))"
              >この端末に取得する</UiButton
            >
            <UiButton
              v-if="isPending(row.fetch?.status)"
              variant="borderless"
              @click="(close(), emit('cancelFetch', row.track.id))"
              >取得をやめる</UiButton
            >
            <UiButton
              variant="borderless"
              @click="(close(), emit('edit', row.track.id))"
              >曲の情報と歌詞を直す</UiButton
            >
            <UiButton
              v-for="playlist of playlists.filter(
                ({ id }) => id !== currentList
              )"
              :key="playlist.id"
              variant="borderless"
              @click="(close(), emit('addTo', playlist.id, row.track.id))"
              >「{{ playlist.name }}」に足す</UiButton
            >
            <UiButton
              v-if="isPlaylist && row.itemId"
              variant="borderless"
              @click="(close(), emit('remove', row.itemId))"
              >このプレイリストから外す</UiButton
            >
            <UiButton
              variant="warning"
              @click="(close(), emit('removeTrack', row.track.id))"
              >曲を消す</UiButton
            >
          </div>
        </template>
      </UiMenu>
    </div>
  </div>
</template>

<style scoped>
.music-tracks {
  overflow-y: auto;
  min-height: 0;
  height: 100%;
}
.music-tracks__empty {
  padding: 24px;
  opacity: 0.7;
}
.music-tracks__row {
  display: flex;
  align-items: center;
  gap: 8px;
  height: 36px;
  padding: 0 8px 0 0;
  user-select: none;
  content-visibility: auto;
  contain-intrinsic-size: auto 36px;
  border-top: 2px solid transparent;
}
.music-tracks__row:hover {
  background: rgba(127, 127, 127, 0.1);
}
.music-tracks__row--current {
  background: rgba(199, 184, 151, 0.35);
}
.music-tracks__row--over {
  border-top-color: #3b6fd4;
}
.music-tracks__row--dragging {
  opacity: 0.5;
}
.music-tracks__mark {
  flex: 0 0 28px;
  display: flex;
  justify-content: center;
}
.music-tracks__title {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
}
.music-tracks__artist {
  margin-left: 0.5em;
  opacity: 0.6;
  font-size: 0.9em;
}
.music-tracks__fetch {
  opacity: 0.7;
  font-size: 0.85em;
  white-space: nowrap;
}
.music-tracks__row:has(.music-tracks__fetch) .music-tracks__title {
  opacity: 0.6;
}
.music-tracks__length {
  opacity: 0.8;
  font-variant-numeric: tabular-nums;
}
.music-tracks__menu {
  display: flex;
  flex-direction: column;
  align-items: stretch;
  padding: 4px;
}
</style>
