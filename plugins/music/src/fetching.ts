/*
 * 曲の中身をこの端末に取ることの判定 (画面に依らない部分)。
 * nomie の file プラグインは、既定では頼んだ曲だけを取る。取っていない曲は、再生の列で飛ばす
 */

/** 中身の状態の種類 (nomie の中身の口の状態の `status`) */
export type FetchStatus =
  | 'stored'
  | 'notRequested'
  | 'storageFull'
  | 'fetching'
  | 'metered'
  | 'noHolder'
  | 'queued'

/** 頼んであって、まだ手元にそろっていない (やめられる) か */
export function isPending(status: FetchStatus | undefined): boolean {
  return (
    status !== undefined && status !== 'stored' && status !== 'notRequested'
  )
}

/** 行のうち、手元にある最初のもの (無ければ null。取っていない曲から鳴らし始めない) */
export function firstStored<R extends { track: { id: string } }>(
  rows: readonly R[],
  isStored: (trackId: string) => boolean
): R | null {
  return rows.find(({ track }) => isStored(track.id)) ?? null
}

/** 取る (手元に無く、まだ頼んでいない) 曲と、やめる (頼んであって、まだそろっていない) 曲 */
export function splitForFetch(
  trackIds: readonly string[],
  statusOf: (trackId: string) => FetchStatus | undefined
): { toFetch: string[]; pending: string[] } {
  const toFetch: string[] = []
  const pending: string[] = []
  for (const id of new Set(trackIds)) {
    const status = statusOf(id)
    if (isPending(status)) {
      pending.push(id)
    } else if (status !== 'stored') {
      toFetch.push(id)
    }
  }
  return { toFetch, pending }
}
