# nomie-plugins

nomie のユーザーのプラグインをまとめて置くリポジトリ。1 つのプラグインを `plugins/<名前>/` の 1 つのフォルダに置く
(nomie はリポジトリの中のフォルダを指定して取り込める。不都合が出たらリポジトリを分ける)。

| フォルダ         | プラグイン   | 中身                                            |
| ---------------- | ------------ | ----------------------------------------------- |
| `plugins/bookmark/` | `f482.bookmark` | 手本 (ブックマーク)。nomie の「GitHub から作る」で作れる |
| `plugins/music/` | `f482.music` | 音楽のプレイヤー (曲・歌詞・評価・プレイリスト)。手元でビルドした `dist/` を取り込む |

## 置き場所

nomie.dev の中で、nomie の隣に置く (`nomie.dev/nomie` と `nomie.dev/nomie-plugins`)。
各プラグインの型・テスト・ビルドは、nomie のソースと test の helper をそのまま使う (各フォルダの `nomie-paths.ts` と `tsconfig.json` の paths)。
nomie と兄弟のリポジトリ (pinipi・tsutil・vueutil) の依存を入れてから、プラグインのフォルダで `pnpm install` する。

新しいプラグインは、nomie-plugin-sample (手本) か、ここのプラグインのフォルダを写して作る。名前は `<作者>.<名前>`、テーブルの SQL の名前は `<作者>__` で始める。
