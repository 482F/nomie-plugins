/**
 * 2 台目の端末での曲の取得の確かめ (手で回す。テストには入れない)。check-in-nomie.ts と同じく nomie の隣に置き、nix develop の中で走らせる:
 *
 *   pnpm run build && node scripts/check-fetch-in-nomie.ts
 *
 * 中継サーバにワークスペースを作り、1 台目 (空のプロファイル) で 3 曲を取り込んでプレイリストに 2 曲を足す。
 * 2 台目 (別の空のプロファイル) で開き、曲を自動では取らないこと・再生の釦が鳴らさずに知らせること・
 * 曲ごとの取得・プレイリストごとの取得・次へ進むときに取っていない曲を飛ばすことを確かめる。曲は短い wav を作って使う
 */
import { mkdir, mkdtemp, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { BrowserContext, Page } from 'playwright'
import {
  formatMessage,
  launchProfile,
  startDevServer,
  startRelay,
} from '../../../../nomie/client-web/scripts/browser.ts'

const dist = fileURLToPath(new URL('../dist', import.meta.url))
const timeout = 60_000
const workspacePass = 'workspace-pass'

function check(ok: boolean, what: string) {
  if (!ok) {
    throw new Error(`failed: ${what}`)
  }
  console.log(`ok: ${what}`)
}

/** seconds 秒の 8 kHz・16 bit・モノラルの wav (音の高さを曲ごとに変える) */
function wav(seconds: number, hz: number) {
  const rate = 8000
  const samples = rate * seconds
  const buffer = Buffer.alloc(44 + samples * 2)
  buffer.write('RIFF', 0)
  buffer.writeUInt32LE(36 + samples * 2, 4)
  buffer.write('WAVEfmt ', 8)
  buffer.writeUInt32LE(16, 16)
  buffer.writeUInt16LE(1, 20)
  buffer.writeUInt16LE(1, 22)
  buffer.writeUInt32LE(rate, 24)
  buffer.writeUInt32LE(rate * 2, 28)
  buffer.writeUInt16LE(2, 32)
  buffer.writeUInt16LE(16, 34)
  buffer.write('data', 36)
  buffer.writeUInt32LE(samples * 2, 40)
  for (let i = 0; i < samples; i++) {
    buffer.writeInt16LE(
      Math.round(Math.sin((2 * Math.PI * hz * i) / rate) * 8000),
      44 + i * 2
    )
  }
  return buffer
}

const folder = await mkdtemp(join(tmpdir(), 'music-fetch-'))
const album = join(folder, 'album')
await mkdir(album)
for (const [index, hz] of [440, 550, 660].entries()) {
  await writeFile(join(album, `track${index + 1}.wav`), wav(20, hz))
}

const server = await startDevServer()
const relay = await startRelay()
const errors: string[] = []
const contexts: BrowserContext[] = []

async function openPage(label: string) {
  const context = await launchProfile()
  contexts.push(context)
  const page = await context.newPage()
  page.on('console', (message) => {
    void formatMessage(message).then((line) => {
      if (message.type() === 'error') {
        errors.push(`${label}: ${line}`)
        console.log(`  ${label}: ${line}`)
      }
    })
  })
  page.on('pageerror', (error) => errors.push(`${label}: ${String(error)}`))
  return page
}

/** 写しを取り込み、開くか作るフォームで中継サーバのワークスペースを開き、プラグインを使って、音楽の画面を開く */
async function prepare(page: Page, mode: 'create' | 'open', name: string) {
  await page.goto(`${server.url}#/plugins`)
  await page.getByText('写しはまだありません').waitFor({ timeout })
  await page
    .locator('.ui-folder-picker input[type="file"]')
    .nth(0)
    .setInputFiles(dist)
  await page.getByText('f482.music を取り込みました').waitFor({ timeout })

  await page.goto(`${server.url}#/`)
  const form = page.locator(`form[data-form="${mode}"]`)
  await form.locator('input[name="serverUrl"]').fill(relay.url)
  await form.locator('input[name="serverPass"]').fill(relay.pass)
  await form.locator('input[name="name"]').fill(name)
  await form.locator('input[name="workspacePass"]').fill(workspacePass)
  await form.locator('button[type="submit"]').click()
  await page
    .locator('.workspace-header .connection[data-connection="connected"]')
    .waitFor({ timeout })
  const segment = new URL(page.url()).hash.split('/')[2]

  await page.goto(`${server.url}#/plugins`)
  await page.getByRole('button', { name: '使う' }).click()
  await page.getByText('次の起動で足す').waitFor({ timeout })
  await page.getByRole('button', { name: '再読み込み' }).click()
  await page.getByText('使用中').waitFor({ timeout })
  await page.goto(`${server.url}#/w/${segment}/${name}/f482.music/player`)
  await page.getByText('すべての曲').waitFor({ timeout })
}

/** ログインを求められたら、名前を入れてログインする */
async function loginIfAsked(page: Page, handle: string) {
  const dialog = page.locator('.login-dialog, dialog[open]')
  if (await dialog.count()) {
    await dialog.locator('input[name="userHandle"]').fill(handle)
    await dialog.locator('input[name="displayName"]').fill(handle)
    await dialog.locator('button[type="submit"]').click()
  }
}

const unfetched = (page: Page) =>
  page.locator('.music-tracks__row .music-tracks__fetch-button').count()

try {
  const name = `music-${Date.now()}`
  const a = await openPage('a')
  await prepare(a, 'create', name)
  await loginIfAsked(a, 'alice')
  const rowsA = a.locator('.music-tracks__row')
  await a
    .locator('.music .ui-folder-picker input[type="file"]')
    .setInputFiles(album)
  await rowsA.nth(2).waitFor({ timeout })
  check((await rowsA.count()) === 3, '1 台目で 3 曲を取り込んだ')
  check((await unfetched(a)) === 0, '取り込んだ端末には 3 曲とも手元にある')
  await a.getByRole('button', { name: 'プレイリストを作る' }).click()
  await a.waitForURL(/list=/, { timeout })
  await a.getByRole('tab', { name: 'すべての曲' }).click()
  for (const index of [0, 1]) {
    await rowsA
      .nth(index)
      .getByRole('button', { name: /の操作$/ })
      .click()
    await a.getByRole('button', { name: '「プレイリスト 1」に足す' }).click()
  }

  const b = await openPage('b')
  await prepare(b, 'open', name)
  await loginIfAsked(b, 'bob')
  const rowsB = b.locator('.music-tracks__row')
  await rowsB.nth(2).waitFor({ timeout })
  const titles = await rowsB.locator('.music-tracks__title').allInnerTexts()
  console.log(`  titles: ${JSON.stringify(titles)}`)
  // 取らないことを確かめるので、自動で取るなら取り終える程度に待つ
  await b.waitForTimeout(5000)
  check((await unfetched(b)) === 3, '2 台目は 3 曲とも自動では取らない')

  await b.getByRole('button', { name: '再生', exact: true }).click()
  await b
    .getByText('この端末に取得した曲がありません', { exact: false })
    .waitFor({ timeout })
  check(true, '手元に曲が無いとき、再生の釦は鳴らさずに知らせる')

  await rowsB.nth(0).locator('.music-tracks__fetch-button').click()
  await b.waitForFunction(
    () =>
      !document
        .querySelectorAll('.music-tracks__row')[0]
        ?.querySelector('.music-tracks__fetch'),
    undefined,
    { timeout }
  )
  check((await unfetched(b)) === 2, '1 曲だけ取った (雲の印を押す)')

  await b.getByRole('tab', { name: 'プレイリスト 1' }).click()
  await b.waitForURL(/list=/, { timeout })
  await b.waitForFunction(
    () => document.querySelectorAll('.music-tracks__row').length === 2,
    undefined,
    { timeout }
  )
  await b.getByRole('button', { name: 'プレイリストの設定' }).click()
  const fetchList = b.getByRole('button', {
    name: /このプレイリストをこの端末に取得する/,
  })
  const label = await fetchList.innerText()
  console.log(`  menu: ${label}`)
  check(label.includes('(1'), 'プレイリストの取得は、手元に無い 1 曲を数える')
  await fetchList.click()
  await b.waitForFunction(
    () => !document.querySelector('.music-tracks__row .music-tracks__fetch'),
    undefined,
    { timeout }
  )
  check(true, 'プレイリストの 2 曲を取った')

  await b.getByRole('tab', { name: 'すべての曲' }).click()
  await b.waitForFunction(
    () => document.querySelectorAll('.music-tracks__row').length === 3,
    undefined,
    { timeout }
  )
  check((await unfetched(b)) === 1, 'プレイリストに無い 1 曲は取っていない')
  const stored = await rowsB.evaluateAll((rows) =>
    rows
      .filter((row) => !row.querySelector('.music-tracks__fetch'))
      .map((row) =>
        row.querySelector('.music-tracks__title')!.textContent!.trim()
      )
  )
  const titleOf = () => b.locator('.music-player__title').innerText()
  await rowsB.nth(0).dblclick()
  await b
    .locator('.music-player__time')
    .getByText(/^0:0[1-9] \//)
    .waitFor({ timeout })
  const first = await titleOf()
  const seen = [first]
  for (let i = 0; i < 3; i++) {
    await b.getByRole('button', { name: '次の曲' }).click()
    await b.waitForTimeout(800)
    seen.push(await titleOf())
  }
  console.log(
    `  stored: ${JSON.stringify(stored)} played: ${JSON.stringify(seen)}`
  )
  check(
    seen.every((title) => stored.some((s) => s.startsWith(title))),
    '次へ進むと、取っていない曲を飛ばす'
  )
  // 取っていない曲を押すと、取ってから鳴らす
  const last = rowsB.nth(2)
  const lastTitle = (
    await last.locator('.music-tracks__title').innerText()
  ).trim()
  await last.dblclick()
  await b.waitForFunction(
    () =>
      !document
        .querySelectorAll('.music-tracks__row')[2]
        ?.querySelector('.music-tracks__fetch'),
    undefined,
    { timeout }
  )
  await b
    .locator('.music-player__time')
    .getByText(/^0:0[1-9] \//)
    .waitFor({ timeout })
  check(
    lastTitle.startsWith(await titleOf()),
    '取っていない曲を押すと、取ってから鳴らす'
  )
  await b.getByRole('button', { name: '一時停止' }).click()
  check(errors.length === 0, `エラーが無い (${errors.length})`)
} finally {
  for (const context of contexts) {
    await context.close()
  }
  await relay.close()
  await server.close()
}
