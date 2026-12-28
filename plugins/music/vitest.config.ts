import vue from '@vitejs/plugin-vue'
import { defineConfig } from 'vitest/config'
import {
  clientCoreSrcDir,
  sharedModules,
  testHelperDir,
} from './nomie-paths.ts'

/*
 * テストは、nomie のソース (共有のモジュール) と nomie の test の helper をそのまま使う
 * (nomie の端末の層をメモリの DB で用意して、プラグインを動かす)。
 * vue と vue-router は 1 つの実体にする (nomie のソースもこのリポジトリのものを使う)
 */
export default defineConfig({
  plugins: [vue()],
  resolve: {
    alias: [
      ...Object.entries(sharedModules).map(([find, replacement]) => ({
        find,
        replacement,
      })),
      {
        find: /^@nomie\/client-core\/(.*)$/,
        replacement: `${clientCoreSrcDir}/$1`,
      },
      { find: /^@nomie-test\/(.*)$/, replacement: `${testHelperDir}/$1` },
    ],
    dedupe: ['vue', 'vue-router'],
  },
  test: {
    include: ['test/**/*.spec.ts'],
    environment: 'node',
  },
})
