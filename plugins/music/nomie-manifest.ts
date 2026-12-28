import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import type { Plugin } from 'vite'

/*
 * 写しの manifest を出す vite の plugin。根の nomie-plugin.json に、このリポジトリが解決した vue・vue-router の版を
 * `builtWith` として足して、dist に出す (nomie は写しをビルドした Vue と自分の Vue を照らし、合わなければ読まない)。
 * 版は手で書かない (ビルドした版と食い違うため)
 */

const require = createRequire(import.meta.url)

/** このリポジトリが解決した、nomie と共有するモジュールの版 */
export function builtWith(): { 'vue': string; 'vue-router': string } {
  const versionOf = (name: string) =>
    (require(`${name}/package.json`) as { version: string }).version
  return { 'vue': versionOf('vue'), 'vue-router': versionOf('vue-router') }
}

/** 根の nomie-plugin.json に `builtWith` を足したテキスト */
export function manifestText(): string {
  const manifest = JSON.parse(
    readFileSync(new URL('./nomie-plugin.json', import.meta.url), 'utf8')
  ) as object
  return `${JSON.stringify({ ...manifest, builtWith: builtWith() }, null, 2)}\n`
}

/** dist に nomie-plugin.json を出す plugin */
export function nomieManifest(): Plugin {
  return {
    name: 'nomie-manifest',
    generateBundle() {
      this.emitFile({
        type: 'asset',
        fileName: 'nomie-plugin.json',
        source: manifestText(),
      })
    },
  }
}
