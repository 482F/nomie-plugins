import { fileURLToPath } from 'node:url'

/*
 * nomie の共有のモジュールの指定子と、nomie の test の helper の場所 (vite と vitest の設定が使う)。
 * このリポジトリは nomie.dev の中で nomie の隣に置く (nomie-plugins/plugins/music から ../../../nomie)。
 * tsconfig.json の paths も同じ場所を指す
 */
const nomie = (path: string) =>
  fileURLToPath(new URL(`../../../nomie/${path}`, import.meta.url))

/** ビルドでは external にし、テストと型検査では nomie のソースを指す指定子 */
export const sharedModules = {
  '@nomie/plugin-api': nomie('client-core/src/plugin-api.ts'),
  '@nomie/ui-api': nomie('client-web/src/ui/plugin-api.ts'),
}

/** nomie の client-core のソース (テストだけ。`@nomie/client-core/<パス>.ts` を `client-core/src/<パス>.ts` にする) */
export const clientCoreSrcDir = nomie('client-core/src')

/** nomie の test の helper (テストだけ) */
export const testHelperDir = nomie('test/src/helper')
