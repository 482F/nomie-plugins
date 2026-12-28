<script setup lang="ts">
/**
 * 歌詞の編集 (元の mp3-player のキー操作)。
 * Ctrl+Enter: 今の行に今の時刻を付けて次の行へ / Ctrl+Shift+Enter: 下に空の行を足す / Ctrl+0: 今の行を 0 秒にする /
 * Alt+←→: 列の番号を増減 / Alt+↑↓: 色の番号を増減 / Ctrl+S: 保存
 */
import { UiTextArea } from '@nomie/ui-api'
import { nextTick } from 'vue'
import { formatLyricTime } from './lyrics.ts'

const props = defineProps<{ time: number }>()
const raw = defineModel<string>({ required: true })
const emit = defineEmits<{ save: [] }>()

let textarea: HTMLTextAreaElement | null = null

function selectedLine(): number {
  const start = textarea?.selectionStart ?? 0
  return raw.value.slice(0, start).split('\n').length - 1
}

async function moveToLine(index: number) {
  await nextTick()
  if (!textarea) {
    return
  }
  const lines = raw.value.split('\n')
  const offset = lines
    .slice(0, Math.min(index, lines.length))
    .reduce((sum, line) => sum + line.length + 1, 0)
  const at = Math.min(offset, raw.value.length)
  textarea.setSelectionRange(at, at)
  const lineHeight = textarea.scrollHeight / Math.max(lines.length, 1)
  textarea.scrollTop = lineHeight * (index + 1) - textarea.clientHeight / 2
}

function updateLine(index: number, change: (line: string) => string) {
  const lines = raw.value.split('\n')
  while (lines.length <= index) {
    lines.push('')
  }
  lines[index] = change(lines[index]!)
  raw.value = lines.join('\n')
}

const headPattern = /^(\[\d+:\d+\.\d+\])?(\(\d+\))?(\{\d+\})?/

function setTime(index: number, seconds: number) {
  updateLine(
    index,
    (line) => formatLyricTime(seconds) + line.replace(/^\[\d+:\d+\.\d+\]/, '')
  )
}
function shiftMark(index: number, kind: 'column' | 'color', delta: number) {
  updateLine(index, (line) => {
    const [, time = '', column = '', color = ''] = headPattern.exec(line) ?? []
    const rest = line.slice((time + column + color).length)
    const current = Number(
      (kind === 'column' ? column : color).replace(/\D/g, '') || 0
    )
    const next = Math.max(0, current + delta)
    return kind === 'column'
      ? `${time}(${next})${color}${rest}`
      : `${time}${column}{${next}}${rest}`
  })
}

async function onKeydown(event: KeyboardEvent) {
  textarea = event.target as HTMLTextAreaElement
  const index = selectedLine()
  if (event.ctrlKey && event.code === 'Enter') {
    event.preventDefault()
    if (event.shiftKey) {
      const lines = raw.value.split('\n')
      lines.splice(index + 1, 0, '')
      raw.value = lines.join('\n')
    } else {
      setTime(index, props.time)
    }
    await moveToLine(index + 1)
  } else if (event.ctrlKey && event.code === 'Digit0') {
    event.preventDefault()
    setTime(index, 0)
    await moveToLine(index + 1)
  } else if (event.ctrlKey && event.code === 'KeyS') {
    event.preventDefault()
    emit('save')
  } else if (event.altKey) {
    const shift = {
      ArrowLeft: ['column', -1],
      ArrowRight: ['column', 1],
      ArrowDown: ['color', -1],
      ArrowUp: ['color', 1],
    } as const
    const found = shift[event.code as keyof typeof shift]
    if (found) {
      event.preventDefault()
      shiftMark(index, found[0], found[1])
      await moveToLine(index)
    }
  }
}
</script>

<template>
  <div class="music-lyrics-editor">
    <UiTextArea v-model="raw" aria-label="歌詞" @keydown="onKeydown" />
  </div>
</template>

<style scoped>
.music-lyrics-editor {
  width: 100%;
  height: 100%;
}
.music-lyrics-editor > :deep(*) {
  display: flex;
  width: 100%;
  height: 100%;
}
.music-lyrics-editor :deep(textarea) {
  box-sizing: border-box;
  width: 100%;
  height: 100%;
  resize: none;
  font-family: monospace;
}
</style>
