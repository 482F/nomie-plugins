<script setup lang="ts">
/** 上の再生器: 曲名・アーティスト - アルバム・時間、音量、前・停止・再生/一時停止・次、ループ・シャッフル、シーク */
import { UiButton, UiIcon, UiSlider } from '@nomie/ui-api'
import {
  mdiPause,
  mdiPlay,
  mdiRepeatOnce,
  mdiShuffleVariant,
  mdiSkipNext,
  mdiSkipPrevious,
  mdiStop,
  mdiVolumeHigh,
} from '@mdi/js'
import { formatTime } from './lyrics.ts'
import { player } from './player.ts'

defineProps<{ canShuffle: boolean }>()
const emit = defineEmits<{ start: []; shuffle: [] }>()
const state = player.state
</script>

<template>
  <section class="music-player" aria-label="再生">
    <div class="music-player__info">
      <template v-if="state.track">
        <div class="music-player__title">{{ state.track.title }}</div>
        <div class="music-player__sub">
          {{ state.track.artist || '(アーティスト無し)' }} -
          {{ state.track.album || '(アルバム無し)' }}
        </div>
        <div class="music-player__time">
          <span v-if="state.loading">読み込み中</span>
          <span v-else-if="state.error" class="music-player__error">{{
            state.error
          }}</span>
          <span v-else
            >{{ formatTime(state.time) }} /
            {{ formatTime(state.duration) }}</span
          >
        </div>
      </template>
      <div v-else class="music-player__sub">止まっています</div>
    </div>
    <div class="music-player__controls">
      <div class="music-player__volume">
        <UiIcon :path="mdiVolumeHigh" size="S" />
        <UiSlider
          label="音量"
          :model-value="Math.round(state.volume * 100)"
          :min="0"
          :max="100"
          @update:model-value="(v: number) => player.setVolume(v / 100)"
        />
      </div>
      <div class="music-player__buttons">
        <UiButton icon size="M" aria-label="前の曲" @click="player.skip(-1)">
          <UiIcon :path="mdiSkipPrevious" />
        </UiButton>
        <UiButton icon size="M" aria-label="止める" @click="player.stop()">
          <UiIcon :path="mdiStop" />
        </UiButton>
        <UiButton
          v-if="!state.playing"
          icon
          size="L"
          aria-label="再生"
          class="music-player__main"
          @click="emit('start')"
        >
          <UiIcon :path="mdiPlay" size="XL" />
        </UiButton>
        <UiButton
          v-else
          icon
          size="L"
          aria-label="一時停止"
          class="music-player__main"
          @click="player.pause()"
        >
          <UiIcon :path="mdiPause" size="XL" />
        </UiButton>
        <UiButton icon size="M" aria-label="次の曲" @click="player.skip(1)">
          <UiIcon :path="mdiSkipNext" />
        </UiButton>
      </div>
      <div class="music-player__modes">
        <UiButton
          icon
          size="M"
          variant="borderless"
          :selected="state.loop"
          :aria-pressed="state.loop"
          aria-label="1 曲をくり返す"
          @click="player.setLoop(!state.loop)"
        >
          <UiIcon :path="mdiRepeatOnce" />
        </UiButton>
        <UiButton
          icon
          size="M"
          variant="borderless"
          :disabled="!canShuffle"
          aria-label="プレイリストの順を混ぜる"
          @click="emit('shuffle')"
        >
          <UiIcon :path="mdiShuffleVariant" />
        </UiButton>
      </div>
    </div>
    <UiSlider
      class="music-player__seek"
      label="再生の位置"
      :model-value="state.time"
      :min="0"
      :max="state.duration || 0"
      step="any"
      :disabled="!state.track"
      @update:model-value="(v: number) => player.seek(v)"
    />
  </section>
</template>

<style scoped>
.music-player {
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 8px 16px;
}
.music-player__info {
  text-align: center;
  min-height: 72px;
}
.music-player__title {
  font-size: 1.4em;
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
}
.music-player__sub,
.music-player__time {
  opacity: 0.8;
}
.music-player__error {
  color: #d04040;
}
.music-player__controls {
  display: grid;
  grid-template-columns: 1fr auto 1fr;
  align-items: center;
  gap: 8px;
}
.music-player__volume {
  display: flex;
  align-items: center;
  gap: 4px;
  max-width: 200px;
}
.music-player__buttons {
  display: flex;
  align-items: center;
  gap: 8px;
}
.music-player__modes {
  display: flex;
  justify-content: flex-end;
  gap: 4px;
}
</style>
