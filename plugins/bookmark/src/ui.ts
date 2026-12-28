import BookmarkScreen from './BookmarkScreen.vue'
import { bookmarkUi } from './bookmark-ui.ts'

/** 写しの ui の入口 (ページで動く)。名前付きの export `uiPlugins` に、UI プラグインの配列を置く */
export const uiPlugins = [bookmarkUi.implement({ list: BookmarkScreen })]
