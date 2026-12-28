import { defineUi } from '@nomie/ui-api'
import { file } from '@nomie/plugin-api'
import { musicPlugin } from './definition.ts'

/**
 * UI プラグインの宣言 (名前は写しと同じ `f482.music`)。画面の URL は `#/w/<サーバ>/<ワークスペース>/f482.music/player`。
 * `list` は開いているプレイリストの ID (空なら すべての曲)
 */
export const musicUi = defineUi()
  .name('f482.music')
  .plugins({ music: musicPlugin, file })
  .screens({ player: { params: ['list'] } })
  .define()

/** 画面が使う公開面の組 */
export type MusicPlugins = ReturnType<typeof musicUi.usePlugins>['value']
/** 音楽のプラグインの公開面 */
export type MusicFace = MusicPlugins['music']
/** 中身の口 */
export type Blobs = ReturnType<typeof musicUi.useBlobs>['value']
