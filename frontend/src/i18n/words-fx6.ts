// The words of the fixes after the audit of 06.12.2026 (lane core, book/06-dashboards/audit-2026-12-06/FIXES-core.md). Spread last into
// ru.ts / en.ts / ro.ts; en and ro are typed by ru. A key already defined elsewhere and repeated here is a reworded text of that audit.
const ru = {
  // ---- A-01: a protection device whose battery is dead (≤ 5 %)
  'status.deadValve': '{name}: батарея села — может не закрыться', 'status.dead1': '{name}: батарея села — может не сработать',
  'status.deadN': 'Сели батареи защиты: {n}', 'status.valve': 'Кран воды',
  'fx.valveDead': 'батарея села — может не закрыться', 'fx.batteryDead': 'батарея села',
  'fx.say.valveDead': 'Кран может не закрыться — села батарея: {what}',
  'fx.batt.deadValve': 'Батарея {n} % — села. Кран может не закрыться при протечке: замените батарейки',
  'fx.batt.deadSensor': 'Батарея {n} % — села. Датчик может не сработать: замените батарейки',
  'fx.target.missed': 'Прибор не принял {v}°: команда ушла, а уставка не изменилась. Проверьте его и повторите',
  'fx.nodataHint': 'Состояние ещё не пришло — обычно так минуту после перезапуска дома', 'fx.nas.nodata': 'Нет данных от NAS: состояние ещё не пришло',
  'confirm.svc.setting': 'Изменить «{device}»? Это служебная настройка прибора, а не его включение.',
  'fx.sensorNamed': 'датчик «{name}»', /* «Протечка · котёл» is a sensor's name: bare in a summary it reads as a leak */
  'fx.alert': '{name}: {what}', 'fx.feeder': 'Кормушка', 'fx.humidifier': 'Увлажнитель', 'fx.purifier': 'Очиститель воздуха', 'fx.fountain': 'Поилка', 'fx.fountain.dry': 'мало воды — долейте', 'fx.fountain.filter': 'фильтр {v} % — замените',
  'fx.cams.connecting': 'Подключаем камеры…',
  'fx.haz.gas': 'Газ', 'fx.haz.leak': 'Вода', 'fx.haz.door': 'Дверь',
  'fx.ask.closeLens': 'Закрыть объектив камеры «{device}»? Камера перестанет снимать.',
  // CL-15: «батарея» is the cell, a radiator is a radiator
  'status.trv': 'Головка радиатора · {room}',
  'fx.modeUnknown': 'Режим неизвестен', 'fx.heat.finishing': 'Догревает до {v}°', 'fx.boiler.pause': 'Котёл в паузе', 'fx.boiler.pauseFlow': 'Котёл в паузе · подача {v}°',
  'fx.batt.low': 'Батарея {n} % — скоро менять', 'fx.batt.fact': 'Батарея {n} %', 'fx.batt.factDead': 'Батарея села · {n} %',
};
const en: typeof ru = {
  'status.deadValve': '{name}: battery dead — may not close', 'status.dead1': '{name}: battery dead — may not trigger',
  'status.deadN': 'Protection batteries dead: {n}', 'status.valve': 'Water valve',
  'fx.valveDead': 'battery dead — may not close', 'fx.batteryDead': 'battery dead',
  'fx.say.valveDead': 'A valve may not close — battery dead: {what}',
  'fx.batt.deadValve': 'Battery {n} % — dead. The valve may not close on a leak: replace the batteries',
  'fx.batt.deadSensor': 'Battery {n} % — dead. The sensor may not trigger: replace the batteries',
  'fx.target.missed': 'The device did not take {v}°: the command went out but the setpoint did not change. Check it and try again',
  'fx.nodataHint': 'Its state has not come yet — usually for a minute after the house restarts', 'fx.nas.nodata': 'No data from the NAS: its state has not come yet',
  'confirm.svc.setting': 'Change “{device}”? It is a setting of the device, not its power.',
  'fx.sensorNamed': 'sensor “{name}”', /* «Протечка · котёл» is a sensor's name: bare in a summary it reads as a leak */
  'fx.alert': '{name}: {what}', 'fx.feeder': 'Feeder', 'fx.humidifier': 'Humidifier', 'fx.purifier': 'Air purifier', 'fx.fountain': 'Water fountain', 'fx.fountain.dry': 'low water — refill', 'fx.fountain.filter': 'filter {v} % — replace',
  'fx.cams.connecting': 'Connecting the cameras…',
  'fx.haz.gas': 'Gas', 'fx.haz.leak': 'Water', 'fx.haz.door': 'Door',
  'fx.ask.closeLens': 'Close the lens of the camera “{device}”? It will stop recording.',
  'status.trv': 'Radiator head · {room}',
  'fx.modeUnknown': 'Mode not known', 'fx.heat.finishing': 'Warming up to {v}°', 'fx.boiler.pause': 'Boiler pausing', 'fx.boiler.pauseFlow': 'Boiler pausing · flow {v}°',
  'fx.batt.low': 'Battery {n} % — replace soon', 'fx.batt.fact': 'Battery {n} %', 'fx.batt.factDead': 'Battery dead · {n} %',
};
const ro: typeof ru = {
  'status.deadValve': '{name}: bateria descărcată — poate să nu se închidă', 'status.dead1': '{name}: bateria descărcată — poate să nu reacționeze',
  'status.deadN': 'Baterii de protecție descărcate: {n}', 'status.valve': 'Robinet de apă',
  'fx.valveDead': 'bateria descărcată — poate să nu se închidă', 'fx.batteryDead': 'bateria descărcată',
  'fx.say.valveDead': 'Un robinet poate să nu se închidă — bateria descărcată: {what}',
  'fx.batt.deadValve': 'Bateria {n} % — descărcată. Robinetul poate să nu se închidă la o inundație: schimbați bateriile',
  'fx.batt.deadSensor': 'Bateria {n} % — descărcată. Senzorul poate să nu reacționeze: schimbați bateriile',
  'fx.target.missed': 'Dispozitivul nu a primit {v}°: comanda a plecat, dar temperatura setată nu s-a schimbat. Verificați-l și încercați din nou',
  'fx.nodataHint': 'Starea nu a sosit încă — de obicei un minut după repornirea casei', 'fx.nas.nodata': 'Nu sunt date de la NAS: starea nu a sosit încă',
  'confirm.svc.setting': 'Schimbați „{device}”? Este o setare a dispozitivului, nu pornirea lui.',
  'fx.sensorNamed': 'senzorul „{name}”', /* «Протечка · котёл» is a sensor's name: bare in a summary it reads as a leak */
  'fx.alert': '{name}: {what}', 'fx.feeder': 'Hrănitor', 'fx.humidifier': 'Umidificator', 'fx.purifier': 'Purificator de aer', 'fx.fountain': 'Adăpătoare', 'fx.fountain.dry': 'puțină apă — completați', 'fx.fountain.filter': 'filtru {v} % — înlocuiți',
  'fx.cams.connecting': 'Conectăm camerele…',
  'fx.haz.gas': 'Gaz', 'fx.haz.leak': 'Apă', 'fx.haz.door': 'Ușa',
  'fx.ask.closeLens': 'Închideți obiectivul camerei „{device}”? Camera nu va mai filma.',
  'status.trv': 'Cap de calorifer · {room}',
  'fx.modeUnknown': 'Mod necunoscut', 'fx.heat.finishing': 'Încălzește până la {v}°', 'fx.boiler.pause': 'Centrala în pauză', 'fx.boiler.pauseFlow': 'Centrala în pauză · tur {v}°',
  'fx.batt.low': 'Bateria {n} % — de schimbat curând', 'fx.batt.fact': 'Bateria {n} %', 'fx.batt.factDead': 'Bateria descărcată · {n} %',
};
export const wordsFx6 = { ru, en, ro };
