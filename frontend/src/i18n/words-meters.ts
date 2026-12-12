// The meters' words (owner, 12.12.2026: gas and the two electricity meters on top of «Энергия» — ui/meters-strip.tsx, model/meters.ts).
// Spread into ru.ts / en.ts / ro.ts; en and ro are typed by ru.
const ru = {
  'mt.title': 'Счётчики', 'mt.power': 'Электричество', 'mt.kwh': 'кВт·ч', 'mt.lei': 'лей', 'mt.live': 'Считает',
  'mt.noReading': 'Показание ещё не введено', 'mt.offline': 'SPM не отвечает',
};
const en: Record<keyof typeof ru, string> = {
  'mt.title': 'Meters', 'mt.power': 'Electricity', 'mt.kwh': 'kWh', 'mt.lei': 'lei', 'mt.live': 'Counting',
  'mt.noReading': 'No reading entered yet', 'mt.offline': 'The SPM is not answering',
};
const ro: Record<keyof typeof ru, string> = {
  'mt.title': 'Contoare', 'mt.power': 'Electricitate', 'mt.kwh': 'kWh', 'mt.lei': 'lei', 'mt.live': 'Numără',
  'mt.noReading': 'Indicația nu e introdusă încă', 'mt.offline': 'SPM nu răspunde',
};
export const wordsMeters = { ru, en, ro };
