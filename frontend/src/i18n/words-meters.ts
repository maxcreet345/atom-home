// The meters' words (owner, 12.12.2026: gas and the two electricity meters on top of «Энергия» — ui/meters-strip.tsx, model/meters.ts).
// Spread into ru.ts / en.ts / ro.ts; en and ro are typed by ru.
const ru = {
  'mt.title': 'Счётчики', 'mt.power': 'Электричество', 'mt.kwh': 'кВт·ч', 'mt.lei': 'лей', 'mt.live': 'Считает',
  'mt.noReading': 'Показание ещё не введено', 'mt.offline': 'SPM не отвечает', 'mt.prev': 'Предыдущий счётчик', 'mt.next': 'Следующий счётчик', 'mt.of': '{i} из {n}',
};
const en: Record<keyof typeof ru, string> = {
  'mt.title': 'Meters', 'mt.power': 'Electricity', 'mt.kwh': 'kWh', 'mt.lei': 'lei', 'mt.live': 'Counting',
  'mt.noReading': 'No reading entered yet', 'mt.offline': 'The SPM is not answering', 'mt.prev': 'Previous meter', 'mt.next': 'Next meter', 'mt.of': '{i} of {n}',
};
const ro: Record<keyof typeof ru, string> = {
  'mt.title': 'Contoare', 'mt.power': 'Electricitate', 'mt.kwh': 'kWh', 'mt.lei': 'lei', 'mt.live': 'Numără',
  'mt.noReading': 'Indicația nu e introdusă încă', 'mt.offline': 'SPM nu răspunde', 'mt.prev': 'Contorul anterior', 'mt.next': 'Contorul următor', 'mt.of': '{i} din {n}',
};
export const wordsMeters = { ru, en, ro };
