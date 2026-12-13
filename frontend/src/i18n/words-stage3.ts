// The words of stage 3 of the audit of 12.12.2026 (UX and texts, owner's answers 10 and 14). Spread last into ru.ts / en.ts / ro.ts.
const ru = {
  'take.collapse': 'Свернуть',
  'take.stuckValve': '{name} не закрылся — перекройте воду вручную', 'take.afterLeak': 'Протечка устранена', 'take.afterLeakSub': 'Если там сухо — откройте воду',
  'take.openWater': 'Открыть воду', 'sec.ask.waterOpenAfter': 'Протечка была в {t}{place}. Проверьте, что там сухо. Открыть воду? Вода пойдёт сразу.',
  'error.plainOnly': '1', 'error.deviceNoAnswer': 'Устройство не ответило. Попробуйте через минуту',
  'take.leakNext': 'Вытрите воду и найдите, откуда течёт. Воду не открывайте, пока не станет сухо', 'sec.valveClosedWet': 'закрыт из-за протечки',
};
const en: typeof ru = {
  'take.collapse': 'Minimise',
  'take.stuckValve': '{name} did not close — shut the water by hand', 'take.afterLeak': 'The leak is over', 'take.afterLeakSub': 'If it is dry there, turn the water on',
  'take.openWater': 'Turn the water on', 'sec.ask.waterOpenAfter': 'There was a leak at {t}{place}. Check that it is dry there. Turn the water on? Water flows at once.',
  'error.plainOnly': '', 'error.deviceNoAnswer': 'The device did not respond. Try again in a minute',
  'take.leakNext': 'Wipe up the water and find where it comes from. Do not open the water until it is dry', 'sec.valveClosedWet': 'closed because of the leak',
};
const ro: typeof ru = {
  'take.collapse': 'Restrânge',
  'take.stuckValve': '{name} nu s-a închis — opriți apa manual', 'take.afterLeak': 'Inundația s-a oprit', 'take.afterLeakSub': 'Dacă e uscat acolo, porniți apa',
  'take.openWater': 'Porniți apa', 'sec.ask.waterOpenAfter': 'A fost o inundație la {t}{place}. Verificați că e uscat acolo. Porniți apa? Apa pornește imediat.',
  'error.plainOnly': '1', 'error.deviceNoAnswer': 'Dispozitivul nu a răspuns. Încercați peste un minut',
  'take.leakNext': 'Ștergeți apa și găsiți de unde curge. Nu deschideți apa până nu e uscat', 'sec.valveClosedWet': 'închis din cauza inundației',
};
export const wordsStage3 = { ru, en, ro };
