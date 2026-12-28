<script setup lang="ts">
/**
 * 音楽の画面: 上に再生器、左にプレイリストのタブ・検索・曲の一覧、右に歌詞 (と、曲の情報と歌詞の編集)。
 * Space で再生と一時停止、Ctrl+←→ で 3 秒戻る・進む (入力欄の中では効かない)
 */
import {
  UiButton,
  UiFolderPicker,
  UiIcon,
  UiMenu,
  UiTabBar,
  UiTextField,
  type UiTab,
} from '@nomie/ui-api'
import { mdiCog, mdiPencil } from '@mdi/js'
import { computed, ref, shallowRef, watch } from 'vue'
import { useRouter } from 'vue-router'
import LyricsEditor from './LyricsEditor.vue'
import LyricsView from './LyricsView.vue'
import PlayerBar from './PlayerBar.vue'
import TrackEditor from './TrackEditor.vue'
import TrackList from './TrackList.vue'
import { player } from './player.ts'
import { allTracks, useMusic } from './use-music.ts'

const music = useMusic()
const router = useRouter()
const state = player.state

// タブ (隠したプレイリストは出さない。開いているものは隠していても出す)
const showHidden = ref(false)
const tabs = computed<UiTab[]>(() => [
  { id: allTracks, label: 'すべての曲' },
  ...music.playlists.value
    .filter(
      ({ id, hidden }) =>
        showHidden.value || !hidden || id === music.listId.value
    )
    .map(({ id, name, hidden }) => ({
      id,
      label: hidden ? `${name} (隠す)` : name,
    })),
])
const currentPlaylist = computed(() =>
  music.playlists.value.find(({ id }) => id === music.listId.value)
)
function open(id: string) {
  void router.push(music.listLink(id))
}
async function addPlaylist() {
  open(await music.addPlaylist())
}

const renaming = ref<string | null>(null)
async function rename() {
  const playlist = currentPlaylist.value
  if (playlist && renaming.value !== null && renaming.value.trim() !== '') {
    await music.renamePlaylist(playlist.id, renaming.value.trim())
  }
  renaming.value = null
}

// 右の欄: 歌詞・歌詞の編集・曲の情報の編集
const panel = ref<'lyrics' | 'editLyrics' | 'editTrack'>('lyrics')
const editingTrack = ref<string | null>(null)
const lyrics = shallowRef('')
const draft = ref('')
const shownTrack = computed(() => {
  const id = editingTrack.value ?? state.track?.id ?? null
  return id === null ? null : (music.tracks.value.get(id) ?? null)
})
watch(
  () => [shownTrack.value?.id, music.tracks.value] as const,
  async ([id]) => {
    lyrics.value = id ? await music.getLyrics(id) : ''
  },
  { immediate: true }
)
function editTrack(id: string) {
  editingTrack.value = id
  panel.value = 'editTrack'
}
function editLyrics() {
  if (!shownTrack.value) {
    return
  }
  editingTrack.value = shownTrack.value.id
  draft.value = lyrics.value
  panel.value = 'editLyrics'
}
async function saveLyrics() {
  const track = shownTrack.value
  if (track && draft.value !== lyrics.value) {
    await music.editText(track.id, 'lyrics', draft.value)
  }
}
function closePanel() {
  panel.value = 'lyrics'
  editingTrack.value = null
}
// 編集中は 1 曲をくり返す (元の mp3-player と同じ。時刻を付けながら聞き直すため)
watch(panel, (value, old) => {
  if (value === 'editLyrics') {
    player.setLoop(true)
  } else if (old === 'editLyrics') {
    player.setLoop(false)
  }
})

function onKeydown(event: KeyboardEvent) {
  const target = event.target as HTMLElement
  if (['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)) {
    return
  }
  if (event.code === 'Space') {
    event.preventDefault()
    if (state.playing) {
      player.pause()
    } else {
      music.start()
    }
  } else if (event.ctrlKey && event.code === 'ArrowRight') {
    event.preventDefault()
    void player.seek(state.time + 3)
  } else if (event.ctrlKey && event.code === 'ArrowLeft') {
    event.preventDefault()
    void player.seek(state.time - 3)
  }
}
</script>

<template>
  <div class="music" tabindex="0" @keydown="onKeydown">
    <PlayerBar
      class="music__player"
      :can-shuffle="music.listId.value !== allTracks"
      @start="music.start()"
      @shuffle="music.shuffle()"
    />
    <div class="music__body">
      <section class="music__lists" aria-label="プレイリスト">
        <div class="music__tabs">
          <UiTabBar
            :model-value="music.listId.value"
            :tabs="tabs"
            add-label="プレイリストを作る"
            @update:model-value="open"
            @add="addPlaylist"
          />
          <UiMenu>
            <template #activator="{ menuBaseEl, open: openMenu }">
              <UiButton
                :ref="menuBaseEl"
                icon
                size="M"
                variant="borderless"
                aria-label="プレイリストの設定"
                @click="openMenu"
              >
                <UiIcon :path="mdiCog" size="S" />
              </UiButton>
            </template>
            <template #menu="{ close }">
              <div class="music__menu">
                <UiButton
                  v-if="music.unfetchedInList.value > 0"
                  variant="borderless"
                  class="music__fetch-list"
                  @click="(close(), music.fetchList())"
                  >{{
                    currentPlaylist ? 'このプレイリスト' : 'すべての曲'
                  }}をこの端末に取得する ({{
                    music.unfetchedInList.value
                  }}
                  曲)</UiButton
                >
                <UiButton
                  v-if="music.pendingInList.value > 0"
                  variant="borderless"
                  class="music__cancel-list"
                  @click="(close(), music.cancelList())"
                  >取得をやめる ({{ music.pendingInList.value }} 曲)</UiButton
                >
                <UiButton
                  v-if="currentPlaylist"
                  variant="borderless"
                  @click="(close(), (renaming = currentPlaylist.name))"
                  >名前を変える</UiButton
                >
                <UiButton
                  v-if="currentPlaylist"
                  variant="borderless"
                  @click="
                    (close(),
                    music.setPlaylistHidden(
                      currentPlaylist.id,
                      !currentPlaylist.hidden
                    ))
                  "
                  >{{
                    currentPlaylist.hidden ? 'タブに出す' : 'タブから隠す'
                  }}</UiButton
                >
                <UiButton
                  variant="borderless"
                  @click="(close(), (showHidden = !showHidden))"
                  >{{
                    showHidden ? '隠したものを出さない' : '隠したものも出す'
                  }}</UiButton
                >
                <UiButton
                  v-if="currentPlaylist"
                  variant="warning"
                  @click="
                    (close(),
                    music.removePlaylist(currentPlaylist.id),
                    open(allTracks))
                  "
                  >プレイリストを消す</UiButton
                >
              </div>
            </template>
          </UiMenu>
        </div>
        <form
          v-if="renaming !== null"
          class="music__rename"
          @submit.prevent="rename"
        >
          <UiTextField v-model="renaming" label="名前" name="playlist-name" />
          <UiButton type="submit" size="S">変える</UiButton>
          <UiButton variant="secondary" size="S" @click="renaming = null"
            >やめる</UiButton
          >
        </form>
        <div class="music__search">
          <UiTextField
            v-model="music.query.value"
            type="search"
            placeholder="曲名・アーティスト・歌詞で探す"
            aria-label="曲を探す"
          />
          <UiFolderPicker variant="secondary" @pick="music.importPicked"
            >フォルダから取り込む</UiFolderPicker
          >
        </div>
        <div v-if="music.missing.value > 0" class="music__fetch">
          <span
            >この端末に無い曲が {{ music.missing.value }} 曲あります
            (再生するときは飛ばします)</span
          >
          <UiButton
            size="S"
            variant="secondary"
            @click="
              music.fetchTracks(
                music.visibleRows.value.map(({ track }) => track.id)
              )
            "
            >全部取得する</UiButton
          >
        </div>
        <p v-if="music.notice.value" class="music__status" role="status">
          {{ music.notice.value }}
        </p>
        <p v-if="music.importing.value" class="music__status" role="status">
          取り込み中 {{ music.importing.value.done }} /
          {{ music.importing.value.total }}
        </p>
        <p
          v-else-if="music.lastImport.value?.failed.length"
          class="music__status music__status--error"
          role="alert"
        >
          取り込めなかったファイル:
          {{ music.lastImport.value.failed.join(', ') }}
        </p>
        <p v-if="music.error.value" class="music__status music__status--error">
          読めませんでした: {{ String(music.error.value) }}
        </p>
        <TrackList
          class="music__tracks"
          :rows="music.visibleRows.value"
          :is-playlist="music.listId.value !== allTracks"
          :filtered="music.query.value.trim() !== ''"
          :playlists="music.playlists.value"
          :current-list="music.listId.value"
          @play="music.playRow"
          @rate="music.rate"
          @move="music.moveItem"
          @remove="music.removeItem"
          @edit="editTrack"
          @add-to="music.addToPlaylist"
          @remove-track="music.removeTrack"
          @fetch="(id) => music.fetchTracks([id])"
          @cancel-fetch="(id) => music.cancelTracks([id])"
          @drop="music.importTransfer"
        />
      </section>
      <section class="music__side" aria-label="歌詞">
        <template v-if="panel === 'editTrack' && shownTrack">
          <TrackEditor
            :track="shownTrack"
            @save-text="
              (field, value) => music.editText(shownTrack!.id, field, value)
            "
            @save-number="
              (field, value) => music.editNumber(shownTrack!.id, field, value)
            "
            @remove="(music.removeTrack(shownTrack.id), closePanel())"
            @close="closePanel"
          />
          <UiButton variant="secondary" @click="editLyrics"
            >歌詞を直す</UiButton
          >
        </template>
        <template v-else-if="panel === 'editLyrics' && shownTrack">
          <div class="music__side-head">
            <span>「{{ shownTrack.title }}」の歌詞</span>
            <UiButton size="S" @click="(saveLyrics(), closePanel())"
              >保存</UiButton
            >
            <UiButton size="S" variant="secondary" @click="closePanel"
              >やめる</UiButton
            >
          </div>
          <LyricsEditor
            v-model="draft"
            class="music__editor"
            :time="state.time"
            @save="saveLyrics"
          />
          <LyricsView
            class="music__lyrics-preview"
            :raw="draft"
            :duration="shownTrack.duration"
            :time="state.time"
          />
        </template>
        <template v-else>
          <div class="music__side-head">
            <UiButton
              icon
              size="M"
              variant="borderless"
              aria-label="歌詞を直す"
              :disabled="!shownTrack"
              @click="editLyrics"
            >
              <UiIcon :path="mdiPencil" size="S" />
            </UiButton>
          </div>
          <LyricsView
            v-if="shownTrack"
            class="music__lyrics"
            :raw="lyrics"
            :duration="shownTrack.duration"
            :time="state.time"
          />
        </template>
      </section>
    </div>
  </div>
</template>

<style scoped>
.music {
  display: flex;
  flex-direction: column;
  height: 100%;
  min-height: 0;
  outline: none;
  text-align: left;
}
.music__body {
  flex: 1;
  min-height: 0;
  display: grid;
  grid-template-columns: minmax(320px, 1fr) minmax(240px, 1fr);
  gap: 16px;
  padding: 0 16px 16px;
}
.music__lists,
.music__side {
  display: flex;
  flex-direction: column;
  gap: 8px;
  min-height: 0;
}
.music__tabs {
  display: flex;
  align-items: center;
  gap: 4px;
  overflow-x: auto;
}
.music__menu {
  display: flex;
  flex-direction: column;
  padding: 4px;
}
.music__rename,
.music__search {
  display: flex;
  align-items: flex-end;
  gap: 8px;
}
.music__search > :first-child {
  flex: 1;
}
.music__fetch {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 0.9em;
  opacity: 0.85;
}
.music__status {
  margin: 0;
  opacity: 0.8;
}
.music__status--error {
  color: #d04040;
  opacity: 1;
}
.music__tracks {
  flex: 1;
}
.music__side-head {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 8px;
}
.music__lyrics {
  flex: 1;
  min-height: 0;
}
.music__editor {
  flex: 1;
  min-height: 160px;
}
.music__lyrics-preview {
  flex: 1;
  min-height: 0;
}
@media (max-width: 720px) {
  .music__body {
    grid-template-columns: 1fr;
  }
}
</style>
