// The words of stage 3 of the audit of 12.12.2026 (UX and texts, owner's answers 10 and 14). Spread last into ru.ts / en.ts / ro.ts.
const ru = {
  'take.collapse': 'Свернуть', 'sec.checkedOn': 'проверен {d}', 'sec.set.leakTest': 'Проверка датчиков протечки', 'sec.set.leakTestHint': '30 минут: намочите каждый датчик салфеткой. Краны закроются, Станции промолчат, вам придут тихие уведомления', 'sec.set.leakTestOn': 'Идёт проверка — до {t}', 'take.undoClean': 'Отменить',
  'take.stuckValve': '{name} не закрылся — перекройте воду вручную', 'take.afterLeak': 'Протечка устранена', 'take.afterLeakSub': 'Если там сухо — откройте воду',
  'take.openWater': 'Открыть воду', 'sec.ask.waterOpenAfter': 'Протечка была в {t}{place}. Проверьте, что там сухо. Открыть воду? Вода пойдёт сразу.',
  'error.plainOnly': '1', 'error.deviceNoAnswer': 'Устройство не ответило. Попробуйте через минуту', 'error.notAccepted': 'Дом не принял эту команду. Проверьте, что выбрано, и повторите',
  'take.leakNext': 'Вытрите воду и найдите, откуда течёт. Воду не открывайте, пока не станет сухо', 'sec.valveClosedWet': 'закрыт из-за протечки',
};
const en: typeof ru = {
  'take.collapse': 'Minimise', 'sec.checkedOn': 'checked {d}', 'sec.set.leakTest': 'Leak sensor test', 'sec.set.leakTestHint': '30 minutes: wet each sensor with a cloth. The valves close, the speakers stay silent, you get quiet notifications', 'sec.set.leakTestOn': 'Test running — until {t}', 'take.undoClean': 'Cancel',
  'take.stuckValve': '{name} did not close — shut the water by hand', 'take.afterLeak': 'The leak is over', 'take.afterLeakSub': 'If it is dry there, turn the water on',
  'take.openWater': 'Turn the water on', 'sec.ask.waterOpenAfter': 'There was a leak at {t}{place}. Check that it is dry there. Turn the water on? Water flows at once.',
  'error.plainOnly': '', 'error.deviceNoAnswer': 'The device did not respond. Try again in a minute', 'error.notAccepted': 'The home did not accept the command. Check your choice and try again',
  'take.leakNext': 'Wipe up the water and find where it comes from. Do not open the water until it is dry', 'sec.valveClosedWet': 'closed because of the leak',
};
const ro: typeof ru = {
  'take.collapse': 'Restrânge', 'sec.checkedOn': 'verificat {d}', 'sec.set.leakTest': 'Verificarea senzorilor de inundație', 'sec.set.leakTestHint': '30 de minute: udați fiecare senzor cu un șervețel. Robinetele se închid, boxele tac, primiți notificări discrete', 'sec.set.leakTestOn': 'Verificare în curs — până la {t}', 'take.undoClean': 'Anulează',
  'take.stuckValve': '{name} nu s-a închis — opriți apa manual', 'take.afterLeak': 'Inundația s-a oprit', 'take.afterLeakSub': 'Dacă e uscat acolo, porniți apa',
  'take.openWater': 'Porniți apa', 'sec.ask.waterOpenAfter': 'A fost o inundație la {t}{place}. Verificați că e uscat acolo. Porniți apa? Apa pornește imediat.',
  'error.plainOnly': '1', 'error.deviceNoAnswer': 'Dispozitivul nu a răspuns. Încercați peste un minut', 'error.notAccepted': 'Casa nu a acceptat comanda. Verificați ce ați ales și repetați',
  'take.leakNext': 'Ștergeți apa și găsiți de unde curge. Nu deschideți apa până nu e uscat', 'sec.valveClosedWet': 'închis din cauza inundației',
};
export const wordsStage3 = { ru, en, ro };
