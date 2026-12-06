// Release «classic», step 4 (logic fixes ported from design-2026 pass 3, the Codex review and the studio's proposals): the words of the
// «setup» area. New keys only; spread into ru.ts / en.ts / ro.ts after the main dictionary. en and ro are typed by ru (the same keys).
// Plural forms: "{n} zero/many|{n} one|{n} few|{n} many" (i18n/index.ts).
const ru = {
  'setup.err.entityUnknown': 'В доме нет такой сущности: {id}. Проверьте написание',
  // SETUP-10: «Устройства» hidden — the tabs inside them stay on the main screen's tiles only
  'setup.sections.tabsOff': '«Устройства» скрыты из меню: эта вкладка откроется только плиткой на главной',
  // SETUP-13: a reading with no name of its own is called by what it measures
  'setup.dc.pm25': 'PM2.5', 'setup.dc.pm10': 'PM10', 'setup.dc.pm1': 'PM1',
  // CODEX-001: a custom button whose action the house always asks about — its «Спрашивать подтверждение» is on and held, and says why
  'setup.alwaysAsks': 'Это действие всегда спрашивает',
  // «Порядок»: a whole number in a range, said under the field (SET-13)
  'setup.err.order': 'Целое число от −999 до 999',
  // «Объединить с» (SET-04): asked first; the device it went into says what it holds and lets it go
  'setup.merge.ask': 'Объединить «{name}» с «{into}»? Строка «{name}» уйдёт из списка, её сущности будут в карточке «{into}». Отделить можно там же.',
  'setup.merge.yes': 'Объединить', 'setup.merged': 'В составе: {list}', 'setup.unmerge': 'Отделить',
  // «Разделы» (SET-05): the menu and the tabs of «Устройства», each row with what its switch does
  // «Сбросить правки» (SET-11): said in its own words, not as an import
  'setup.reset.done': 'Настройки панели сброшены',
  // «Модули» (SET-18): a required field nobody would fill
  'setup.err.required': 'Обязательное поле: дом сам не нашёл сущность — укажите её',
  // no connection with the house (SET-14): the settings wait
  'setup.offline': 'Нет связи с домом. Настройки можно будет менять, когда связь вернётся.',
  // «Добавить изменение тарифа» waits while today has a price (SET-15)
  'setup.tariff.addToday': 'Цена с сегодняшнего дня уже есть — измените её в строке выше',
  'setup.sections.menu': 'Меню', 'setup.sections.tabs': 'Вкладки «Устройств»',
  'setup.sections.menuLine': 'Пункт меню «{name}» и его страница',
  'setup.sections.systemsLine': 'Пункт меню и список всех устройств. Климат, уборка и камеры — отдельно, ниже',
  'setup.sections.tabLine': 'Вкладка «{name}» внутри «Устройств»',
};
const en: typeof ru = {
  'setup.err.entityUnknown': 'The house has no such entity: {id}. Check the spelling',
  'setup.sections.tabsOff': '“Devices” is hidden from the menu: this tab opens only from its tile on Home',
  'setup.dc.pm25': 'PM2.5', 'setup.dc.pm10': 'PM10', 'setup.dc.pm1': 'PM1',
  'setup.alwaysAsks': 'This action always asks',
  'setup.err.order': 'A whole number from −999 to 999',
  'setup.merge.ask': 'Merge “{name}” into “{into}”? The row “{name}” leaves the list, its entities go into the card “{into}”. It can be separated there.',
  'setup.merge.yes': 'Merge', 'setup.merged': 'Includes: {list}', 'setup.unmerge': 'Separate',
  'setup.reset.done': 'The panel settings were reset',
  'setup.err.required': 'Required: the house did not find this entity by itself — enter it',
  'setup.offline': 'No connection with the house. The settings can be changed once it is back.',
  'setup.tariff.addToday': 'A price from today is already there — change it in its row above',
  'setup.sections.menu': 'Menu', 'setup.sections.tabs': 'Tabs of “Devices”',
  'setup.sections.menuLine': 'The menu item “{name}” and its page',
  'setup.sections.systemsLine': 'The menu item and the list of all devices. Climate, cleaning and cameras are separate, below',
  'setup.sections.tabLine': 'The tab “{name}” inside “Devices”',
};
const ro: typeof ru = {
  'setup.err.entityUnknown': 'Casa nu are o asemenea entitate: {id}. Verificați scrierea',
  'setup.sections.tabsOff': '„Dispozitive” e ascuns din meniu: fila se deschide doar din placa ei de pe ecranul principal',
  'setup.dc.pm25': 'PM2.5', 'setup.dc.pm10': 'PM10', 'setup.dc.pm1': 'PM1',
  'setup.alwaysAsks': 'Această acțiune cere mereu confirmare',
  'setup.err.order': 'Un număr întreg de la −999 la 999',
  'setup.merge.ask': 'Uniți „{name}” cu „{into}”? Rândul „{name}” dispare din listă, entitățile lui trec în cardul „{into}”. Se pot separa tot acolo.',
  'setup.merge.yes': 'Unește', 'setup.merged': 'Include: {list}', 'setup.unmerge': 'Separă',
  'setup.reset.done': 'Setările panoului au fost resetate',
  'setup.err.required': 'Câmp obligatoriu: casa nu a găsit singură entitatea — introduceți-o',
  'setup.offline': 'Nu există conexiune cu casa. Setările vor putea fi modificate când revine conexiunea.',
  'setup.tariff.addToday': 'Există deja un preț de azi — modificați-l în rândul de mai sus',
  'setup.sections.menu': 'Meniu', 'setup.sections.tabs': 'File în „Dispozitive”',
  'setup.sections.menuLine': 'Punctul de meniu „{name}” și pagina lui',
  'setup.sections.systemsLine': 'Punctul de meniu și lista tuturor dispozitivelor. Climatul, curățenia și camerele sunt separat, mai jos',
  'setup.sections.tabLine': 'Fila „{name}” din „Dispozitive”',
};
export const wordsSetup = { ru, en, ro };
