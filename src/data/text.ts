// All player-facing copy. Language is picked once at module load; same names and types in every language.
import * as EN from './text.en'
import * as TR from './text.tr'

export type { RivalLineKey, GuardianLineKey } from './text.en'

const stored = typeof localStorage !== 'undefined' ? localStorage.getItem('nookhatch.lang') : null
const nav = typeof navigator !== 'undefined' ? navigator.language : ''
export type Lang = 'en' | 'tr'
export const LANG: Lang = stored === 'tr' || stored === 'en' ? stored : nav?.startsWith('tr') ? 'tr' : 'en'

export const setLang = (l: Lang): void => {
  localStorage.setItem('nookhatch.lang', l)
  location.reload()
}

const T = LANG === 'tr' ? TR : EN

export const RIVAL_INFO: typeof EN.RIVAL_INFO = T.RIVAL_INFO
export const RIVAL_LINES: typeof EN.RIVAL_LINES = T.RIVAL_LINES
export const RIVAL_STORY: typeof EN.RIVAL_STORY = T.RIVAL_STORY
export const GUARDIAN_LINES: typeof EN.GUARDIAN_LINES = T.GUARDIAN_LINES
export const VILLAGERS: typeof EN.VILLAGERS = T.VILLAGERS
export const REQUEST_TEXT: typeof EN.REQUEST_TEXT = T.REQUEST_TEXT
export const TUTORIAL: typeof EN.TUTORIAL = T.TUTORIAL
export const HINTS: typeof EN.HINTS = T.HINTS
export const HATCH_LINES: typeof EN.HATCH_LINES = T.HATCH_LINES
export const LETTER: typeof EN.LETTER = T.LETTER
export const STAMPS: typeof EN.STAMPS = T.STAMPS
export const UI_TEXT: typeof EN.UI_TEXT = T.UI_TEXT
export const SYS: typeof EN.SYS = T.SYS
