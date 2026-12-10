// Short number + name helpers for the HUD. Turkish reads 'B' as bin (thousand), so it gets its own scale and a decimal comma.
import { LANG, type Lang } from '../data/text'

const UNITS: Record<Lang, string[]> = { en: ['K', 'M', 'B', 'T', 'Qa'], tr: ['B', 'Mn', 'Mr', 'Tn', 'Kn'] }
const dec = (s: string, lang: Lang) => (lang === 'tr' ? s.replace('.', ',') : s)

export const fmt = (n: number, lang: Lang = LANG): string => {
  if (n < 1000) return String(Math.floor(n))
  const u = UNITS[lang]
  let i = -1
  while (n >= 1000 && i < u.length - 1) { n /= 1000; i++ }
  return (n < 100 ? dec(n.toFixed(1).replace(/\.0$/, ''), lang) : Math.floor(n)) + u[i]
}
export const rate = (n: number, lang: Lang = LANG) => (n < 10 ? dec(n.toFixed(1).replace(/\.0$/, ''), lang) : fmt(n, lang))

/** avatar letter: skip a leading title ('Mayor Pim', 'Kayıkçı Wren') so both languages show the person's initial */
export const initial = (name: string) => name.replace(/^(Grandpa|Mayor|Muhtar|Kayıkçı) /, '').charAt(0).toUpperCase()
