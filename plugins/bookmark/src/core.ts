import { bookmarkPlugin } from './definition.ts'

/** 写しの core の入口 (本体で動く)。名前付きの export `plugins` に、definePlugin で作った定義の配列を置く */
export const plugins = [bookmarkPlugin]
