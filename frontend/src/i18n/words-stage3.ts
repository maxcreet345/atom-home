// The words of stage 3 of the audit of 12.12.2026 (UX and texts, owner's answers 10 and 14). Spread last into ru.ts / en.ts / ro.ts.
const ru = {
  'take.collapse': 'Свернуть',
  'error.plainOnly': '1', 'error.deviceNoAnswer': 'Устройство не ответило. Попробуйте через минуту',
  'take.leakNext': 'Вытрите воду и найдите, откуда течёт. Воду не открывайте, пока не станет сухо', 'sec.valveClosedWet': 'закрыт из-за протечки',
};
const en: typeof ru = {
  'take.collapse': 'Minimise',
  'error.plainOnly': '', 'error.deviceNoAnswer': 'The device did not respond. Try again in a minute',
  'take.leakNext': 'Wipe up the water and find where it comes from. Do not open the water until it is dry', 'sec.valveClosedWet': 'closed because of the leak',
};
const ro: typeof ru = {
  'take.collapse': 'Restrânge',
  'error.plainOnly': '1', 'error.deviceNoAnswer': 'Dispozitivul nu a răspuns. Încercați peste un minut',
  'take.leakNext': 'Ștergeți apa și găsiți de unde curge. Nu deschideți apa până nu e uscat', 'sec.valveClosedWet': 'închis din cauza inundației',
};
export const wordsStage3 = { ru, en, ro };
