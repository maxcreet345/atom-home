// Release «classic», step 4 (logic fixes ported from design-2026 pass 3, the Codex review and the studio's proposals): the words of the
// «setup» area. New keys only; spread into ru.ts / en.ts / ro.ts after the main dictionary. en and ro are typed by ru (the same keys).
// Plural forms: "{n} zero/many|{n} one|{n} few|{n} many" (i18n/index.ts).
const ru = {
  // CODEX-001: a custom button whose action the house always asks about — its «Спрашивать подтверждение» is on and held, and says why
  'setup.alwaysAsks': 'Это действие всегда спрашивает',
  // «Порядок»: a whole number in a range, said under the field (SET-13)
  'setup.err.order': 'Целое число от −999 до 999',
  // «Объединить с» (SET-04): asked first; the device it went into says what it holds and lets it go
  'setup.merge.ask': 'Объединить «{name}» с «{into}»? Строка «{name}» уйдёт из списка, её сущности будут в карточке «{into}». Отделить можно там же.',
  'setup.merge.yes': 'Объединить', 'setup.merged': 'В составе: {list}', 'setup.unmerge': 'Отделить',
};
const en: typeof ru = {
  'setup.alwaysAsks': 'This action always asks',
  'setup.err.order': 'A whole number from −999 to 999',
  'setup.merge.ask': 'Merge “{name}” into “{into}”? The row “{name}” leaves the list, its entities go into the card “{into}”. It can be separated there.',
  'setup.merge.yes': 'Merge', 'setup.merged': 'Includes: {list}', 'setup.unmerge': 'Separate',
};
const ro: typeof ru = {
  'setup.alwaysAsks': 'Această acțiune cere mereu confirmare',
  'setup.err.order': 'Un număr întreg de la −999 la 999',
  'setup.merge.ask': 'Uniți „{name}” cu „{into}”? Rândul „{name}” dispare din listă, entitățile lui trec în cardul „{into}”. Se pot separa tot acolo.',
  'setup.merge.yes': 'Unește', 'setup.merged': 'Include: {list}', 'setup.unmerge': 'Separă',
};
export const wordsSetup = { ru, en, ro };
