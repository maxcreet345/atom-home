// The words of stage 4 of the audit of 12.12.2026 for «Воздух» (H-03, answer 13: a stuffy night said in the morning, no push) and the doors and
// windows of «Безопасность → Датчики» (U-12: since when, the last openings, a weak radio with its number). Spread after wordsStage3.
const ru = {
  'module.air.night': 'Ночью {room} было душно: до {v}\u00a0ppm в\u00a0{t}',
  'module.air.nightNamed': 'Ночью было душно — {room}: до {v}\u00a0ppm в\u00a0{t}',
  'c4a.door.closedSince': 'закрыта · с {t}', 'c4a.door.openSince': 'открыта с {t}', 'c4a.door.closed': 'закрыта', 'c4a.door.open': 'открыта',
  'c4a.window.closedSince': 'закрыто · с {t}', 'c4a.window.openSince': 'открыто с {t}', 'c4a.window.closed': 'закрыто', 'c4a.window.open': 'открыто',
  'c4a.openings': 'Последние открытия', 'c4a.openings.none': 'За последние дни не открывали', 'c4a.door.stillOpen': 'открыта сейчас', 'c4a.window.stillOpen': 'открыто сейчас',
  'c4a.dur.lt1': 'меньше минуты', 'c4a.dur.min': '{n} мин', 'c4a.dur.h': '{h} ч', 'c4a.dur.hm': '{h} ч {m} мин',
  'c4a.weak.lqi': 'слабый сигнал\u00a0(LQI\u00a0{v})', 'c4a.weak.dbm': 'слабый сигнал\u00a0({v}\u00a0дБм)',
  'c4a.weak.advice': 'переставьте ближе или замените батарейку', 'c4a.weak.adviceBattery': 'переставьте ближе или замените батарейку {b}',
  'c4a.sig.lqi': '{w} · LQI {v}', 'c4a.sig.dbm': '{w} · {v} дБм',
};
const en: typeof ru = {
  'module.air.night': 'Stuffy last night {room}: up to {v}\u00a0ppm at\u00a0{t}',
  'module.air.nightNamed': 'Stuffy last night — {room}: up to {v}\u00a0ppm at\u00a0{t}',
  'c4a.door.closedSince': 'closed · since {t}', 'c4a.door.openSince': 'open since {t}', 'c4a.door.closed': 'closed', 'c4a.door.open': 'open',
  'c4a.window.closedSince': 'closed · since {t}', 'c4a.window.openSince': 'open since {t}', 'c4a.window.closed': 'closed', 'c4a.window.open': 'open',
  'c4a.openings': 'Last openings', 'c4a.openings.none': 'Not opened in the last days', 'c4a.door.stillOpen': 'open now', 'c4a.window.stillOpen': 'open now',
  'c4a.dur.lt1': 'under a minute', 'c4a.dur.min': '{n} min', 'c4a.dur.h': '{h} h', 'c4a.dur.hm': '{h} h {m} min',
  'c4a.weak.lqi': 'weak signal\u00a0(LQI\u00a0{v})', 'c4a.weak.dbm': 'weak signal\u00a0({v}\u00a0dBm)',
  'c4a.weak.advice': 'move it closer or replace the battery', 'c4a.weak.adviceBattery': 'move it closer or replace the {b} battery',
  'c4a.sig.lqi': '{w} · LQI {v}', 'c4a.sig.dbm': '{w} · {v} dBm',
};
const ro: typeof ru = {
  'module.air.night': 'Noaptea a fost aer închis {room}: până la {v}\u00a0ppm la\u00a0{t}',
  'module.air.nightNamed': 'Noaptea a fost aer închis — {room}: până la {v}\u00a0ppm la\u00a0{t}',
  'c4a.door.closedSince': 'închisă · din {t}', 'c4a.door.openSince': 'deschisă din {t}', 'c4a.door.closed': 'închisă', 'c4a.door.open': 'deschisă',
  'c4a.window.closedSince': 'închisă · din {t}', 'c4a.window.openSince': 'deschisă din {t}', 'c4a.window.closed': 'închisă', 'c4a.window.open': 'deschisă',
  'c4a.openings': 'Ultimele deschideri', 'c4a.openings.none': 'Nu s-a deschis în ultimele zile', 'c4a.door.stillOpen': 'deschisă acum', 'c4a.window.stillOpen': 'deschisă acum',
  'c4a.dur.lt1': 'sub un minut', 'c4a.dur.min': '{n} min', 'c4a.dur.h': '{h} h', 'c4a.dur.hm': '{h} h {m} min',
  'c4a.weak.lqi': 'semnal slab\u00a0(LQI\u00a0{v})', 'c4a.weak.dbm': 'semnal slab\u00a0({v}\u00a0dBm)',
  'c4a.weak.advice': 'mutați-l mai aproape sau schimbați bateria', 'c4a.weak.adviceBattery': 'mutați-l mai aproape sau schimbați bateria {b}',
  'c4a.sig.lqi': '{w} · LQI {v}', 'c4a.sig.dbm': '{w} · {v} dBm',
};
export const wordsC4AirDoors = { ru, en, ro };
