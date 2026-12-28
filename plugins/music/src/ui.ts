import MusicScreen from './MusicScreen.vue'
import { musicUi } from './music-ui.ts'

/** 写しの ui の入口 (ページで動く)。名前付きの export `uiPlugins` に、UI プラグインの配列を置く */
export const uiPlugins = [musicUi.implement({ player: MusicScreen })]
