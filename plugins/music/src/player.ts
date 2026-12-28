import { reactive, readonly } from 'vue'
import { blobOf, type TrackSummary } from './definition.ts'
import type { Blobs } from './music-ui.ts'

/*
 * ページに 1 つの再生器 (design.md の「再生」)。画面を移っても鳴り続ける (部品の外に持つ)。
 * 中身は nomie の中身の口で読み、Blob URL にして <audio> に渡す。Media Session の口で OS のメディアの操作を受ける。
 * 音量・ループ・再生中の曲は、このページの中だけに持つ (端末ごとの設定の仕組みができたらそこへ)
 */

/** 再生の列の 1 つ (プレイリストの項目か、すべての曲の曲) */
export type QueueEntry = { key: string; track: TrackSummary }

type State = {
  /** 再生の列がどこのものか (プレイリストの ID。すべての曲なら null) */
  source: string | null
  queue: QueueEntry[]
  /** 列の中の今の曲の key (止めていれば null) */
  current: string | null
  track: TrackSummary | null
  playing: boolean
  /** 中身を読んでいる間 */
  loading: boolean
  /** 今の位置 (秒) */
  time: number
  /** 長さ (秒) */
  duration: number
  volume: number
  loop: boolean
  /** 最後の失敗 (読めない・再生できない) */
  error: string | null
}

const state = reactive<State>({
  source: null,
  queue: [],
  current: null,
  track: null,
  playing: false,
  loading: false,
  time: 0,
  duration: 0,
  volume: 1,
  loop: false,
  error: null,
})

let audio: HTMLAudioElement | null = null
let url: string | null = null
let opening: AbortController | null = null
let blobs: Blobs | null = null
let frame: number | null = null
/** 曲の中身が手元にあるか (画面が渡す。次へ進むときに、手元に無い曲を飛ばす) */
let isAvailable: (trackId: string) => boolean = () => true

function element(): HTMLAudioElement {
  if (audio) {
    return audio
  }
  audio = new Audio()
  audio.preload = 'auto'
  audio.addEventListener('ended', () => {
    if (state.loop) {
      void seek(0).then(resume)
    } else {
      void skip(1)
    }
  })
  audio.addEventListener('play', () => {
    state.playing = true
    tick()
  })
  audio.addEventListener('pause', () => {
    state.playing = false
    state.time = audio?.currentTime ?? 0
  })
  audio.addEventListener('loadedmetadata', () => {
    if (audio && Number.isFinite(audio.duration)) {
      state.duration = audio.duration
    }
  })
  audio.addEventListener('error', () => {
    state.error = '再生できないファイルです'
    state.playing = false
  })
  setupMediaSession()
  return audio
}

/** 再生している間、画面の時刻を毎フレーム進める (歌詞を滑らかに流すため) */
function tick() {
  if (frame !== null) {
    return
  }
  const step = () => {
    frame = null
    if (!audio) {
      return
    }
    state.time = audio.currentTime
    updatePositionState()
    if (!audio.paused) {
      frame = requestAnimationFrame(step)
    }
  }
  frame = requestAnimationFrame(step)
}

function releaseUrl() {
  if (url) {
    URL.revokeObjectURL(url)
    url = null
  }
}

/** 列を替える (表示しているプレイリストが変わったときなど)。今の曲が列から消えても鳴らし続け、次へ進むと列の先頭に戻る */
function setQueue(source: string | null, queue: QueueEntry[]) {
  state.source = source
  state.queue = queue
  if (state.current !== null) {
    const entry = queue.find(({ key }) => key === state.current)
    if (entry) {
      state.track = entry.track
      updateMetadata()
    }
  }
}

/** 列の曲を初めから鳴らす。中身が手元に無ければ取ってくる (取るまで待つ) */
async function play(entry: QueueEntry, from: Blobs) {
  blobs = from
  opening?.abort()
  const controller = new AbortController()
  opening = controller
  const media = element()
  media.pause()
  state.current = entry.key
  state.track = entry.track
  state.time = 0
  state.duration = entry.track.duration / 1000
  state.error = null
  state.loading = true
  updateMetadata()
  try {
    const blob = await from.open(blobOf(entry.track.id), {
      signal: controller.signal,
    })
    if (controller.signal.aborted) {
      return
    }
    releaseUrl()
    url = URL.createObjectURL(blob)
    media.src = url
    media.volume = state.volume
    await media.play()
  } catch (error) {
    if (!controller.signal.aborted) {
      console.error(error)
      state.error = '曲を読めませんでした'
    }
  } finally {
    if (opening === controller) {
      opening = null
      state.loading = false
    }
  }
}

async function resume() {
  if (!audio?.src) {
    // まだ何も読んでいなければ、列の今の曲 (無ければ先頭) を鳴らす
    const entry =
      state.queue.find(({ key }) => key === state.current) ?? state.queue[0]
    if (entry && blobs) {
      await play(entry, blobs)
    }
    return
  }
  await audio.play().catch((error: unknown) => {
    console.error(error)
  })
}

function pause() {
  audio?.pause()
}

/** 止めて、今の曲を外す */
function stop() {
  opening?.abort()
  opening = null
  audio?.pause()
  audio?.removeAttribute('src')
  audio?.load()
  releaseUrl()
  state.current = null
  state.track = null
  state.playing = false
  state.loading = false
  state.time = 0
  if ('mediaSession' in navigator) {
    navigator.mediaSession.metadata = null
  }
}

async function seek(seconds: number) {
  const media = element()
  const time = Math.max(0, Math.min(seconds, state.duration || seconds))
  media.currentTime = time
  state.time = time
  updatePositionState()
}

/**
 * 列の中で delta 個先の曲へ (端から反対の端へ回る)。中身が手元に無い曲は飛ばす (取るのを待たない)。
 * 手元にある曲が 1 つも無ければ止める
 */
async function skip(delta: number) {
  const { queue } = state
  if (queue.length === 0 || !blobs) {
    return
  }
  const index = queue.findIndex(({ key }) => key === state.current)
  const step = delta < 0 ? -1 : 1
  let position = index < 0 && step < 0 ? 0 : index
  let remaining = Math.abs(delta)
  for (let tried = 0; tried < queue.length; tried++) {
    position = (position + step + queue.length) % queue.length
    const entry = queue[position]!
    if (isAvailable(entry.track.id) && --remaining === 0) {
      await play(entry, blobs)
      return
    }
  }
  stop()
}

/** 中身が手元にあるかを答える関数を渡す */
function setAvailability(available: (trackId: string) => boolean) {
  isAvailable = available
}

function setVolume(volume: number) {
  state.volume = Math.min(1, Math.max(0, volume))
  if (audio) {
    audio.volume = state.volume
  }
}

function setLoop(loop: boolean) {
  state.loop = loop
}

function updateMetadata() {
  if (!('mediaSession' in navigator) || typeof MediaMetadata === 'undefined') {
    return
  }
  const track = state.track
  navigator.mediaSession.metadata = track
    ? new MediaMetadata({
        title: track.title,
        artist: track.artist,
        album: track.album,
      })
    : null
}

function updatePositionState() {
  if (!('mediaSession' in navigator) || !audio || !state.duration) {
    return
  }
  try {
    navigator.mediaSession.setPositionState({
      duration: state.duration,
      position: Math.min(audio.currentTime, state.duration),
      playbackRate: audio.playbackRate,
    })
  } catch {
    // 長さが読めていない間は投げる
  }
}

function setupMediaSession() {
  if (!('mediaSession' in navigator)) {
    return
  }
  const session = navigator.mediaSession
  const handlers: [MediaSessionAction, MediaSessionActionHandler][] = [
    ['play', () => void resume()],
    ['pause', pause],
    ['stop', stop],
    ['previoustrack', () => void skip(-1)],
    ['nexttrack', () => void skip(1)],
    [
      'seekto',
      (details) => {
        if (details.seekTime !== undefined) {
          void seek(details.seekTime)
        }
      },
    ],
    [
      'seekbackward',
      (details) => void seek(state.time - (details.seekOffset ?? 10)),
    ],
    [
      'seekforward',
      (details) => void seek(state.time + (details.seekOffset ?? 10)),
    ],
  ]
  for (const [action, handler] of handlers) {
    try {
      session.setActionHandler(action, handler)
    } catch {
      // 対応していない操作
    }
  }
}

/** 再生器 (状態は読み取り専用。変えるのは関数で) */
export const player = {
  state: readonly(state),
  setQueue,
  play,
  resume,
  pause,
  stop,
  seek,
  skip,
  setAvailability,
  setVolume,
  setLoop,
}
