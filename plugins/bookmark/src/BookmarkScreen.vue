<script setup lang="ts">
import { UiButton, UiTextField } from '@nomie/ui-api'
import { shallowRef } from 'vue'
import { bookmarkUi } from './bookmark-ui.ts'

/* ブックマークの一覧と、足す・消す (部品は nomie の @nomie/ui-api のものを使う) */

const plugins = bookmarkUi.usePlugins()
const user = bookmarkUi.useCurrentUser()
const list = bookmarkUi.useWatch(({ bookmark }) => bookmark.core.list())
const url = shallowRef('')
const title = shallowRef('')
const error = shallowRef<string | null>(null)

async function add() {
  error.value = null
  try {
    await plugins.value.bookmark.operator.add(
      url.value,
      title.value || url.value
    )
    url.value = ''
    title.value = ''
  } catch (e) {
    error.value = String(e)
  }
}

async function remove(target: string) {
  await plugins.value.bookmark.operator.remove(target)
}
</script>

<template>
  <section class="f482-bookmark">
    <p v-if="user === null">足すにはログインします</p>
    <form v-else @submit.prevent="add">
      <UiTextField v-model="url" label="URL" name="url" type="url" />
      <UiTextField v-model="title" label="名前" name="title" />
      <UiButton type="submit" :disabled="url === ''">足す</UiButton>
    </form>
    <p v-if="error">{{ error }}</p>
    <p v-if="list.status === 'loading'">読んでいます</p>
    <p v-else-if="list.status === 'error'">{{ String(list.error) }}</p>
    <ul v-else class="f482-bookmark__list">
      <li v-for="item in list.value" :key="item.url">
        <a :href="item.url" target="_blank" rel="noreferrer">{{
          item.title
        }}</a>
        <UiButton
          v-if="user !== null"
          variant="secondary"
          @click="remove(item.url)"
        >
          消す
        </UiButton>
      </li>
    </ul>
  </section>
</template>

<style scoped>
.f482-bookmark__list li {
  display: flex;
  gap: 0.5em;
  align-items: center;
}
</style>
