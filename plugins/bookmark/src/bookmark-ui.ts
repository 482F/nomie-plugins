import { defineUi } from '@nomie/ui-api'
import { bookmarkPlugin } from './definition.ts'

/**
 * UI プラグインの宣言 (名前は写しと同じ作者の `<作者>.<名前>`)。画面の URL は `#/w/<サーバ>/<ワークスペース>/f482.bookmark/list`
 */
export const bookmarkUi = defineUi()
  .name('f482.bookmark')
  .plugins({ bookmark: bookmarkPlugin })
  .screens({ list: { params: [] } })
  .define()
