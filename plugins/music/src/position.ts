/*
 * 並びの位置 (分数の添字)。0〜9 と a〜z の 36 進の小数点以下の桁を、文字列の大小で比べる。
 * どの 2 つの位置の間にも新しい位置を作れるので、並べ替えは動かした項目の位置を変えるだけでよい。
 * 末尾は 0 にしない (同じ値の書き方を 1 つにし、どの位置の前にも位置を作れるようにする)。
 * 同じ位置が重なったら (別の端末で同時に同じ間に入れたとき)、使う側が項目の ID で並べる
 */

const digits = '0123456789abcdefghijklmnopqrstuvwxyz'
const base = digits.length
const keyPattern = /^[0-9a-z]*[1-9a-z]$/

/** 位置として正しい文字列か (空でなく、使える文字だけで、末尾が 0 でない) */
export function isValidPosition(value: string): boolean {
  return value.length <= 1024 && keyPattern.test(value)
}

const digitAt = (value: string, index: number) => digits.indexOf(value[index]!)

/** a < b の間の位置。a は空文字列 (先頭)、b は null (末尾) でもよい */
function midpoint(a: string, b: string | null): string {
  if (b !== null) {
    // 共通の頭は残して、その後ろで間を作る
    let n = 0
    while (n < b.length && (a[n] ?? '0') === b[n]) {
      n++
    }
    if (n > 0) {
      return b.slice(0, n) + midpoint(a.slice(n), b.slice(n))
    }
  }
  const low = a === '' ? 0 : digitAt(a, 0)
  const high = b === null ? base : digitAt(b, 0)
  if (high - low > 1) {
    return digits[Math.round((low + high) / 2)]!
  }
  // 隣り合う桁: b が 2 桁以上なら b の 1 桁目だけで a より大きく b より小さい
  if (b !== null && b.length > 1) {
    return b.slice(0, 1)
  }
  return digits[low]! + midpoint(a.slice(1), null)
}

/** before と after の間の位置。before が null なら先頭、after が null なら末尾。before < after でなければ例外 */
export function positionBetween(
  before: string | null,
  after: string | null
): string {
  for (const value of [before, after]) {
    if (value !== null && !isValidPosition(value)) {
      throw new Error(`invalid position: ${value}`)
    }
  }
  if (before !== null && after !== null && before >= after) {
    throw new Error(`position ${before} is not before ${after}`)
  }
  return midpoint(before ?? '', after)
}

/** before と after の間に、昇順の位置を count 個作る (半分ずつに分けて作るので、長さは件数の対数で伸びる) */
export function positionsBetween(
  before: string | null,
  after: string | null,
  count: number
): string[] {
  if (count <= 0) {
    return []
  }
  const middle = positionBetween(before, after)
  const left = Math.floor((count - 1) / 2)
  return [
    ...positionsBetween(before, middle, left),
    middle,
    ...positionsBetween(middle, after, count - 1 - left),
  ]
}
