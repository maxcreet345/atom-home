// The words of stage 4 of the audit of 12.12.2026, plugs (owner's «вариант A», answers 14 and 17; B-06, B-09, B-13). Spread into ru.ts / en.ts / ro.ts.
const ru = {
  'c4.waiting': 'Включена · ждёт', 'c4.on': 'Включено', 'c4.quiet': 'Счётчик молчит с {d}', 'c4.defrost': 'Оттайка · {w}',
  'c4.plug': 'Розетка', 'c4.set.title': 'Розетка: таймер и защита',
  'c4.set.timer': 'Таймер выключения', 'c4.set.timerAfter': 'Выключить через', 'c4.set.timerHint': 'после включения',
  'c4.set.protect': 'Защита по мощности', 'c4.set.protectOver': 'Отключать выше', 'c4.set.protectHint': 'выключится, если прибор возьмёт больше',
  'c4.set.outage': 'После пропажи света',
  'c4.outage.on': 'Включиться', 'c4.outage.off': 'Остаться выключенной', 'c4.outage.keep': 'Как было', 'c4.outage.toggle': 'Переключиться',
  'c4.off': 'Выключена', 'c4.min': '{n} мин', 'c4.h': '{n} ч', 'c4.hmin': '{h} ч {m} мин', 'c4.w': '{v} Вт',
  'c4.ask.value': '{device}: {setting} — «{value}»?', 'c4.ask.on': '{device}: включить «{setting}»?', 'c4.ask.off': '{device}: выключить «{setting}»?',
};
const en: typeof ru = {
  'c4.waiting': 'On · idle', 'c4.on': 'On', 'c4.quiet': 'Meter silent since {d}', 'c4.defrost': 'Defrosting · {w}',
  'c4.plug': 'Plug', 'c4.set.title': 'Plug: timer and protection',
  'c4.set.timer': 'Auto-off timer', 'c4.set.timerAfter': 'Switch off after', 'c4.set.timerHint': 'once switched on',
  'c4.set.protect': 'Power protection', 'c4.set.protectOver': 'Cut off above', 'c4.set.protectHint': 'the plug switches off if the appliance draws more',
  'c4.set.outage': 'After a power cut',
  'c4.outage.on': 'Switch on', 'c4.outage.off': 'Stay off', 'c4.outage.keep': 'As it was', 'c4.outage.toggle': 'Toggle',
  'c4.off': 'Off', 'c4.min': '{n} min', 'c4.h': '{n} h', 'c4.hmin': '{h} h {m} min', 'c4.w': '{v} W',
  'c4.ask.value': '{device}: {setting} — “{value}”?', 'c4.ask.on': '{device}: turn on “{setting}”?', 'c4.ask.off': '{device}: turn off “{setting}”?',
};
const ro: typeof ru = {
  'c4.waiting': 'Pornită · așteaptă', 'c4.on': 'Pornit', 'c4.quiet': 'Contorul tace din {d}', 'c4.defrost': 'Dezghețare · {w}',
  'c4.plug': 'Priză', 'c4.set.title': 'Priză: temporizator și protecție',
  'c4.set.timer': 'Oprire automată', 'c4.set.timerAfter': 'Oprește după', 'c4.set.timerHint': 'de la pornire',
  'c4.set.protect': 'Protecție la putere', 'c4.set.protectOver': 'Oprește peste', 'c4.set.protectHint': 'priza se oprește dacă aparatul cere mai mult',
  'c4.set.outage': 'După o pană de curent',
  'c4.outage.on': 'Pornește', 'c4.outage.off': 'Rămâne oprită', 'c4.outage.keep': 'Cum a fost', 'c4.outage.toggle': 'Comută',
  'c4.off': 'Oprită', 'c4.min': '{n} min', 'c4.h': '{n} h', 'c4.hmin': '{h} h {m} min', 'c4.w': '{v} W',
  'c4.ask.value': '{device}: {setting} — „{value}”?', 'c4.ask.on': '{device}: porniți „{setting}”?', 'c4.ask.off': '{device}: opriți „{setting}”?',
};
export const wordsC4Plugs = { ru, en, ro };
