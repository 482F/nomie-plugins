import { createTableDef, definePlugin } from '@nomie/plugin-api'

/*
 * ブックマークのプラグインの定義 (core と ui の両方の入口が import する。ビルドでは入口ごとに同じ定義が入る)。
 * 名前は `<作者>.<名前>`、テーブルの SQL の名前は `<作者>__` で始める (nomie が照らし合わせて断る)。
 * body のスキーマを変えるときは、必ずその type の version を上げる (上げずに変えた写しは nomie が取り込みを断る。
 * test/format.spec.ts の固定ファイルでも気づける)
 */

/** ブックマークのテーブル (URL ごとに 1 行) */
export const bookmarks = createTableDef(
  'f482__bookmarks',
  ({ string }) => ({
    url: { type: string(), notNull: true },
    title: { type: string(), notNull: true },
  }),
  { primaryKey: ['url'] }
)

/** ブックマークの 1 行 */
export type Bookmark = { url: string; title: string }

export const bookmarkPlugin = definePlugin()
  .name('f482.bookmark')
  .table({ bookmarks })
  .schema(({ string }) => ({
    add: { version: 1, body: { url: string(), title: string() } },
    remove: { version: 1, body: { url: string() } },
  }))
  .repository({
    read: ({ store }) => ({
      list: async (): Promise<Bookmark[]> =>
        (await store.table(bookmarks).select`ORDER BY url`).map(
          ({ url, title }) => ({ url, title })
        ),
    }),
    write: ({ store }) => ({
      save: (bookmark: Bookmark) => store.table(bookmarks).saveAll([bookmark]),
      remove: (url: string) =>
        store.table(bookmarks).delete`WHERE url = ${url}`,
    }),
  })
  .consumer(({ repo }) => ({
    add: async (_meta, body) => {
      await repo.save(body)
    },
    remove: async (_meta, body) => {
      await repo.remove(body.url)
    },
  }))
  .operation(() => ({
    add: (url: string, title: string) => [{ url, title }],
    remove: (url: string) => [{ url }],
  }))
  .core(({ repo }) => ({
    list: () => repo.list(),
  }))
  .define()
