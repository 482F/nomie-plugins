import { describePluginFormat } from '@nomie/client-core/plugin-format.ts'
import {
  checkPluginFormat,
  describeViolation,
  updatePluginLock,
  writeJson,
  type PluginFormatLock,
} from '@nomie-test/format-lock.ts'
import { readFile } from 'node:fs/promises'
import { expect, test } from 'vitest'
import { musicPlugin } from '../src/definition.ts'

/*
 * 形式の固定。body のスキーマとテーブル定義を format/f482.music.json に残し、許されない変化 (版を上げずに body を変えた、など) で落ちる。
 * type を足したか版を上げたら `UPDATE_FORMAT=1 pnpm run test` で固定ファイルに書き足す (固定済みの版は書き換えない)
 */

const lockPath = 'format/f482.music.json'

test('形式の固定', async () => {
  const current = describePluginFormat(musicPlugin)
  const lock = await readFile(lockPath, 'utf8')
    .then((text) => JSON.parse(text) as PluginFormatLock)
    .catch(() => undefined)
  if (process.env['UPDATE_FORMAT'] === '1') {
    await writeJson(lockPath, updatePluginLock(current, lock))
    return
  }
  expect(
    checkPluginFormat(musicPlugin.name, current, lock).map(describeViolation)
  ).toStrictEqual([])
})
