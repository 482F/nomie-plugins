<script setup lang="ts">
/**
 * 歌詞を時刻に合わせて流す (元の mp3-player の表示)。今の行を真ん中に置き、行の中の進み具合に合わせて少しずつ送る。
 * 空の行は、次の行までの時間に合わせて高さを伸ばす。列ごとに並べ、色の印に従う
 */
import { computed } from 'vue'
import { parseLyrics } from './lyrics.ts'

const props = defineProps<{
  raw: string
  /** 曲の長さ (ミリ秒) */
  duration: number
  /** 今の位置 (秒) */
  time: number
}>()

const lineHeight = 24
const columns = computed(() => parseLyrics(props.raw, props.duration))
const now = computed(() => Math.round(props.time * 1000))

/** 列ごとの、文のある行の間の平均の時間 (空の行の高さの基準) */
const averages = computed(() =>
  columns.value.map((column) => {
    const diffs = column.flatMap((line, i) => {
      const next = column[i + 1]
      return line.text !== '' && next ? [next.time - line.time] : []
    })
    return diffs.length
      ? diffs.reduce((sum, d) => sum + d, 0) / diffs.length
      : 1
  })
)
const heights = computed(() =>
  columns.value.map((column, i) =>
    column.map((line, j) => {
      const next = column[j + 1]
      if (line.text !== '' || !next) {
        return lineHeight
      }
      return Math.max(
        lineHeight / 4,
        lineHeight * ((next.time - line.time) / averages.value[i]!)
      )
    })
  )
)
const currentIndices = computed(() =>
  columns.value.map((column) => {
    const index = column.findIndex(({ time }) => now.value < time) - 1
    return index === -2 ? column.length - 1 : Math.max(index, 0)
  })
)
/** 列ごとの送る量 (px)。前の行の高さの和と、今の行の中の進み具合 */
const offsets = computed(() =>
  columns.value.map((column, i) => {
    const index = currentIndices.value[i]!
    const height = heights.value[i]!
    const start = column[index]?.time ?? 0
    const end = column[index + 1]?.time ?? Infinity
    const ratio =
      end === Infinity ? 0 : Math.min(1, (now.value - start) / (end - start))
    const past = height.slice(0, index).reduce((sum, h) => sum + h, 0)
    return past + (height[index] ?? 0) * ratio
  })
)
</script>

<template>
  <div class="music-lyrics" :style="{ '--line': `${lineHeight}px` }">
    <p
      v-if="columns.length === 0 && raw.trim() !== ''"
      class="music-lyrics__plain"
    >
      {{ raw }}
    </p>
    <p v-else-if="columns.length === 0" class="music-lyrics__empty">
      歌詞はありません
    </p>
    <div v-else class="music-lyrics__columns">
      <div
        v-for="(column, i) of columns"
        :key="i"
        class="music-lyrics__column"
        :style="{ transform: `translateY(${-offsets[i]!}px)` }"
      >
        <div
          v-for="(line, j) of column"
          :key="j"
          class="music-lyrics__line"
          :class="{ 'music-lyrics__line--current': currentIndices[i] === j }"
          :style="{
            color: line.color || undefined,
            height: `${heights[i]![j]}px`,
          }"
        >
          {{ line.text }}
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.music-lyrics {
  height: 100%;
  overflow: hidden;
  line-height: var(--line);
  cursor: default;
}
.music-lyrics__plain {
  white-space: pre-wrap;
  overflow-y: auto;
  height: 100%;
  margin: 0;
}
.music-lyrics__empty {
  opacity: 0.6;
}
.music-lyrics__columns {
  display: flex;
  gap: 8px;
  padding-top: 40%;
}
.music-lyrics__column {
  flex: 1;
  min-width: 0;
}
.music-lyrics__line {
  min-height: 0;
  opacity: 0.45;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.music-lyrics__line--current {
  opacity: 1;
}
</style>
