import vue from '@vitejs/plugin-vue'
import { defineConfig } from 'vite'
import { nomieManifest } from './nomie-manifest.ts'
import { sharedModules } from './nomie-paths.ts'

/*
 * 写しのビルド: 入口ごとに 1 回ずつ (`--mode core` と `--mode ui`) library mode で走らせ、dist に core.js・ui.js・ui.css を出す
 * (1 回に 2 つの入口を渡すと、共通の定義が別の chunk になって相対の import が出る。写しは入口の 1 ファイルしか読めない)。
 * nomie の共有のモジュール (@nomie/plugin-api・@nomie/ui-api・vue・vue-router) は external にする (nomie の持つものを使う)。
 * @mdi/js のアイコンは、名前付きで import したものだけが入る。music-metadata は写しに入れる (動的な import もまとめる)。
 * 根の nomie-plugin.json に、解決した vue・vue-router の版 (`builtWith`) を足して dist に出す (nomie-manifest.ts。core のビルドで出す)
 */
export default defineConfig(({ mode }) => {
  if (mode !== 'core' && mode !== 'ui') {
    throw new Error('run vite build with --mode core or --mode ui')
  }
  return {
    plugins: mode === 'core' ? [vue(), nomieManifest()] : [vue()],
    publicDir: false,
    build: {
      // core を先にビルドし、ui は core の出力を残す
      emptyOutDir: mode === 'core',
      minify: false,
      lib: {
        entry: `src/${mode}.ts`,
        formats: ['es'],
        fileName: () => `${mode}.js`,
        cssFileName: 'ui',
      },
      rollupOptions: {
        external: [...Object.keys(sharedModules), 'vue', 'vue-router'],
        // 写しは入口の 1 ファイルしか読めないので、music-metadata の形式ごとの動的な import も 1 つにまとめる
        output: { inlineDynamicImports: true },
      },
    },
  }
})
