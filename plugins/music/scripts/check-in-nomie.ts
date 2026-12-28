/**
 * 写し (dist) を nomie の web 版に取り込んで、画面で一通り動かす確かめ (手で回す。テストには入れない)。
 * nomie の確かめのスクリプトの部品 (dev サーバ・空のプロファイルの chromium) を使うので、nomie の隣に置き、nix develop の中で走らせる:
 *
 *   pnpm run build && node scripts/check-in-nomie.ts <音声のファイルのフォルダ> [画面の写真の置き場所]
 *
 * つながないワークスペースを作り、プラグインを使い、フォルダを取り込み、プレイリストを作って足し、鳴らし、評価し、検索し、
 * 再読み込みの後に評価が残ることを確かめる
 */
import { mkdir } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  formatMessage,
  launchProfile,
  startDevServer,
} from '../../../../nomie/client-web/scripts/browser.ts'

const [folder, shots = '/tmp/music-check'] = process.argv.slice(2)
if (!folder) {
  throw new Error('usage: node scripts/check-in-nomie.ts <folder> [shots]')
}
const dist = fileURLToPath(new URL('../dist', import.meta.url))
const timeout = 60_000

function check(ok: boolean, what: string) {
  if (!ok) {
    throw new Error(`failed: ${what}`)
  }
  console.log(`ok: ${what}`)
}

await mkdir(shots, { recursive: true })
const server = await startDevServer()
const context = await launchProfile()
const errors: string[] = []
try {
  const page = await context.newPage()
  page.on('console', (message) => {
    void formatMessage(message).then((line) => {
      if (message.type() === 'error') {
        errors.push(line)
        console.log(`  ${line}`)
      }
    })
  })
  page.on('pageerror', (error) => errors.push(String(error)))

  await page.goto(`${server.url}#/plugins`)
  await page.getByText('写しはまだありません').waitFor({ timeout })
  await page
    .locator('.ui-folder-picker input[type="file"]')
    .nth(0)
    .setInputFiles(dist)
  await page.getByText('f482.music を取り込みました').waitFor({ timeout })
  check(true, 'nomie が写しを取り込んだ')

  await page.goto(`${server.url}#/`)
  const form = page.locator('form[data-form="local"]')
  await form.locator('input[name="name"]').fill('try')
  await form.getByRole('button', { name: '作って開く' }).click()
  await page.waitForURL(/#\/w\/~/, { timeout })
  const segment = new URL(page.url()).hash.split('/')[2]
  await page.goto(`${server.url}#/plugins`)
  await page.getByRole('button', { name: '使う' }).click()
  await page.getByText('次の起動で足す').waitFor({ timeout })
  await page.getByRole('button', { name: '再読み込み' }).click()
  await page.getByText('使用中').waitFor({ timeout })

  const screen = `${server.url}#/w/${segment}/try/f482.music/player`
  await page.goto(screen)
  await page.getByText('すべての曲').waitFor({ timeout })
  const rows = page.locator('.music-tracks__row')

  // フォルダから取り込む (画面の中の「フォルダから取り込む」)
  await page
    .locator('.music .ui-folder-picker input[type="file"]')
    .setInputFiles(join(folder))
  await rows.nth(2).waitFor({ timeout })
  const titles = await rows.locator('.music-tracks__title').allInnerTexts()
  console.log(`  titles: ${JSON.stringify(titles)}`)
  check(titles.length === 3, '3 曲を取り込んだ')
  check(
    titles.some((t) => t.includes('古い曲名') && t.includes('昔の歌手')),
    'Shift_JIS のタグを読み直した'
  )

  // プレイリストを作って、曲を足す
  await page.getByRole('button', { name: 'プレイリストを作る' }).click()
  await page.waitForURL(/list=/, { timeout })
  await page.getByRole('tab', { name: 'すべての曲' }).click()
  for (const index of [0, 1]) {
    await rows
      .nth(index)
      .getByRole('button', { name: /の操作$/ })
      .click()
    await page.getByRole('button', { name: '「プレイリスト 1」に足す' }).click()
  }
  await page.getByRole('tab', { name: 'プレイリスト 1' }).click()
  await page.waitForURL(/list=/, { timeout })
  await page.waitForFunction(
    () => document.querySelectorAll('.music-tracks__row').length === 2,
    undefined,
    { timeout }
  )
  check(true, 'プレイリストに 2 曲を足した')

  // 鳴らす
  await rows.nth(0).dblclick()
  await page
    .locator('.music-player__time')
    .getByText(/^0:0[2-9] \//)
    .waitFor({ timeout })
  check(true, '鳴って時刻が進んだ')
  const sessionTitle = await page.evaluate(
    () => navigator.mediaSession.metadata?.title ?? null
  )
  check(sessionTitle === '試作の曲 1', `Media Session の曲名 (${sessionTitle})`)
  await page
    .locator('.music-lyrics__line--current')
    .first()
    .getByText(/の行/)
    .waitFor({ timeout })
  check(true, '歌詞の今の行を出した')
  await page.screenshot({ path: join(shots, 'playing.png') })
  await page.getByRole('button', { name: '次の曲' }).click()
  await page
    .locator('.music-player__title')
    .getByText('試作の曲 2')
    .waitFor({ timeout })
  check(true, '次の曲へ進んだ')
  await page.getByRole('button', { name: '一時停止' }).click()

  // 評価して、再読み込みの後も残る
  await rows.nth(1).getByRole('radio', { name: '4' }).click()
  // 検索 (歌詞の文)
  await page.getByRole('tab', { name: 'すべての曲' }).click()
  await page.getByLabel('曲を探す').fill('ふたつめ')
  await page.waitForFunction(
    () => document.querySelectorAll('.music-tracks__row').length === 1,
    undefined,
    { timeout }
  )
  check(
    (await rows.locator('.music-tracks__title').innerText()).includes(
      '試作の曲 1'
    ),
    '歌詞の文で探せた'
  )
  await page.getByLabel('曲を探す').fill('')
  await page.reload()
  await page.getByText('すべての曲').waitFor({ timeout })
  await rows.nth(2).waitFor({ timeout })
  const checked = await page
    .locator(
      '.music-tracks__row[aria-label="試作の曲 2"] [role="radio"][aria-checked="true"]'
    )
    .getAttribute('aria-label')
  check(checked === '4', `再読み込みの後も評価が残った (${checked})`)
  await page.screenshot({ path: join(shots, 'all.png') })

  // 曲の情報を直す
  const old = page.locator('.music-tracks__row[aria-label="古い曲名"]')
  await old.getByRole('button', { name: /の操作$/ }).click()
  await page.getByRole('button', { name: '曲の情報と歌詞を直す' }).click()
  await page
    .locator('form[aria-label="曲の情報"] input[name="artist"]')
    .fill('新しい歌手')
  await page
    .locator('form[aria-label="曲の情報"] input[name="year"]')
    .fill('1998')
  await page.getByRole('button', { name: '保存' }).click()
  await old.getByText('新しい歌手').waitFor({ timeout })
  check(true, '曲の情報を直した')

  // 歌詞を直す: 1 行書いて、Ctrl+Enter で今の時刻を付けて保存する
  await old.dblclick()
  await page.getByRole('button', { name: '歌詞を直す' }).click()
  const editor = page.getByRole('textbox', { name: '歌詞', exact: true })
  await editor.fill('あたらしい歌詞')
  await editor.press('Control+Home')
  await page.waitForTimeout(1200)
  await editor.press('Control+Enter')
  const draft = await editor.inputValue()
  check(
    /^\[00:0\d\.\d\d\]あたらしい歌詞/.test(draft),
    `時刻を付けた (${JSON.stringify(draft)})`
  )
  await page.screenshot({ path: join(shots, 'edit-lyrics.png') })
  await page.getByRole('button', { name: '保存', exact: true }).click()
  await page.getByLabel('曲を探す').fill('あたらしい')
  await page.waitForFunction(
    () => document.querySelectorAll('.music-tracks__row').length === 1,
    undefined,
    { timeout }
  )
  check(true, '直した歌詞で探せた')
  check(errors.length === 0, `ページのエラーが無い (${errors.length})`)
} finally {
  await context.close()
  await server.close()
}
