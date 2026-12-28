<script setup lang="ts">
/**
 * 曲の情報の編集 (曲名・アーティスト・アルバム・アルバムアーティスト・ジャンル・年・トラック番号・ディスク番号)。
 * 変えた項目だけを、保存で 1 つずつ記録する (項目ごとの後勝ちなので、ほかの端末の別の項目の編集を消さない)
 */
import { UiButton, UiConfirmDialog, UiTextField } from '@nomie/ui-api'
import { reactive, ref, watch } from 'vue'
import type { NumberField, TextField, TrackSummary } from './definition.ts'

const props = defineProps<{ track: TrackSummary }>()
const emit = defineEmits<{
  saveText: [field: TextField, value: string]
  saveNumber: [field: NumberField, value: number | null]
  remove: []
  close: []
}>()

const textFields = [
  ['title', '曲名'],
  ['artist', 'アーティスト'],
  ['album', 'アルバム'],
  ['albumArtist', 'アルバムアーティスト'],
  ['genre', 'ジャンル'],
] as const
const numberFields = [
  ['year', '年'],
  ['trackNo', 'トラック番号'],
  ['discNo', 'ディスク番号'],
] as const

const texts = reactive<Record<string, string>>({})
const numbers = reactive<Record<string, string>>({})
const invalid = ref<string | null>(null)
const confirming = ref(false)

function reset(track: TrackSummary) {
  for (const [field] of textFields) {
    texts[field] = track[field]
  }
  for (const [field] of numberFields) {
    numbers[field] = track[field]?.toString() ?? ''
  }
  invalid.value = null
}
watch(() => props.track, reset, { immediate: true })

function save() {
  const parsed: [NumberField, number | null][] = []
  for (const [field, label] of numberFields) {
    const value = numbers[field]!.trim()
    if (value !== '' && !/^\d+$/.test(value)) {
      invalid.value = `${label}は数で書いてください`
      return
    }
    parsed.push([field, value === '' ? null : Number(value)])
  }
  for (const [field] of textFields) {
    if (texts[field] !== props.track[field]) {
      emit('saveText', field, texts[field]!)
    }
  }
  for (const [field, value] of parsed) {
    if (value !== props.track[field]) {
      emit('saveNumber', field, value)
    }
  }
  emit('close')
}
</script>

<template>
  <form class="music-editor" aria-label="曲の情報" @submit.prevent="save">
    <UiTextField
      v-for="[field, label] of textFields"
      :key="field"
      v-model="texts[field]"
      :label="label"
      :name="field"
    />
    <div class="music-editor__numbers">
      <UiTextField
        v-for="[field, label] of numberFields"
        :key="field"
        v-model="numbers[field]"
        :label="label"
        :name="field"
        inputmode="numeric"
      />
    </div>
    <p v-if="invalid" class="music-editor__invalid" role="alert">
      {{ invalid }}
    </p>
    <div class="music-editor__buttons">
      <UiButton type="submit">保存</UiButton>
      <UiButton variant="secondary" @click="emit('close')">やめる</UiButton>
      <UiButton variant="warning" @click="confirming = true">曲を消す</UiButton>
    </div>
    <UiConfirmDialog
      v-if="confirming"
      confirm-label="消す"
      aria-label="曲を消す"
      @confirm="((confirming = false), emit('remove'))"
      @cancel="confirming = false"
    >
      「{{
        track.title
      }}」を、すべてのプレイリストから消します。あなたが足したファイルなら、その中身も消えます。
    </UiConfirmDialog>
  </form>
</template>

<style scoped>
.music-editor {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.music-editor__numbers {
  display: flex;
  gap: 8px;
}
.music-editor__invalid {
  color: #d04040;
  margin: 0;
}
.music-editor__buttons {
  display: flex;
  gap: 8px;
}
</style>
