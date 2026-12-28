# f482.music

音楽のプレイヤー。WSL の mp3-player (Electron) を nomie のプラグインにしたもの。設計は `design.md`。

- 曲のファイルは nomie の file プラグインに入れ、曲の情報 (曲名・アーティスト・アルバムなど)・歌詞 (LRC)・評価 (人ごとに星 0〜5)・プレイリストを、このプラグインの表に持って同期する
- 曲名・アーティスト・アルバム・アルバムアーティスト・ジャンル・歌詞の文を、nomie の本文検索に載せる
- nomie の file は、既定では頼んだ曲だけをこの端末に取る。手元に無い曲は一覧に印を出し、曲ごと (雲の印・行のメニュー) と、プレイリストごと (設定のメニュー) に取得できる。次へ進むときは手元に無い曲を飛ばす
- 画面: `#/w/<サーバ>/<ワークスペース>/f482.music/player` (`?list=<プレイリストの ID>`)

## 開発

1. `pnpm run check`: 型と、nomie の端末の層 (メモリの DB) でプラグインを動かすテスト (収束のテストを含む)。`SQL_YIELD=1 pnpm run test` でも通す
2. body のスキーマを変えるときは、その type の `version` を上げ、`UPDATE_FORMAT=1 pnpm run test` で `format/f482.music.json` に書き足す
3. `pnpm run build`: `dist/` に `nomie-plugin.json`・`core.js`・`ui.js`・`ui.css` ができる (music-metadata を写しに入れるので、`ui.js` は 1 ファイルにまとめてある)
4. nomie の web 版の「プラグイン」(`#/plugins`) で「フォルダから取り込む」から `dist/` を選び、試す用のワークスペースの「使う」を押して再読み込みする
5. 画面で一通り動かす確かめ: `node scripts/check-in-nomie.ts <音声のファイルのフォルダ>` (nix develop の中で。nomie の確かめの部品を使う)。
   取り込み・Shift_JIS のタグ・プレイリスト・再生・Media Session・歌詞・評価・検索・編集を確かめ、画面の写真を `/tmp/music-check` に置く。
   2 台目の端末での取得は `node scripts/check-fetch-in-nomie.ts` (中継サーバと 2 つのプロファイル。自動で取らない・再生の釦・曲ごと・プレイリストごと・飛ばす・押した曲を取ってから鳴らす)

music-metadata (npm) を使うので、nomie の中のビルド (「GitHub から作る」「ソースのフォルダから作る」) では作れない。手元でビルドした `dist/` を取り込む。

## 今できないこと

- 音量・ループ・再生中の曲と位置は保存しない (端末ごとの設定の仕組みができたらそこへ)
- Android で裏に回っても鳴らすこと (ネイティブの再生器が要る。Tauri 版はまだユーザーのプラグインを読まない)
- 項目を選んだ検索 (アーティストだけ、など)。nomie の検索の文字列に `@名前` ができたら足す
- アルバムの画像、再生の回数、m3u8 の読み込み
