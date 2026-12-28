# bookmark (`f482.bookmark`)

nomie のユーザーのプラグインの手本 (ブックマーク)。URL を保存し、tag でタグを付け、一覧の画面を 1 つ持つ。

nomie のプラグインの画面の「GitHub から作る」に `482f/nomie-plugins/plugins/bookmark` を入れると、nomie の中でビルドして取り込める。

- `public/nomie-plugin.json`: manifest
- `src/core.ts`: core の入口 (本体で動く)。定義は `src/definition.ts`
- `src/ui.ts`: ui の入口 (ページで動く)。画面は `src/BookmarkScreen.vue`
- import できるのは相対のパスと nomie の共有のモジュール (`@nomie/plugin-api`・`@nomie/ui-api`・`vue`・`vue-router`) だけ

型・テスト・手元のビルドの設定は、まだこのフォルダに置いていない (手本の元は nomie の隣に置く形で、ここに合わせて直していない)。
