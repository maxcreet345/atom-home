// The street's words (owner, 30.11.2026: «Погода» on the house's own street sensors — ui/weather-sheet.tsx, model/street.ts).
// Spread into ru.ts / en.ts / ro.ts; en and ro are typed by ru.
const ru = {
  'street.where': 'Улица', 'street.shade': 'в тени', 'street.bySensor': 'датчик на улице', 'street.byForecast': 'по прогнозу',
  'street.sun': 'На солнце', 'street.overShade': '+{v}° к тени', 'street.night': 'ночью не показывается',
  'street.hum': 'Влажность', 'street.damp': 'сыро', 'street.dry': 'сухо', 'street.normal': 'норма',
  'street.pres': 'Давление', 'street.mm': 'мм рт. ст.', 'street.up': 'растёт', 'street.down': 'падает', 'street.downFast': 'быстро падает — к непогоде', 'street.steady': 'не меняется',
  'street.day': 'За сутки', 'street.minMax': 'мин · макс',
  'street.sensors': 'Датчики на улице', 'street.shadeSide': 'Теневая сторона', 'street.sunSide': 'Солнечная сторона',
  'street.forecast': 'Прогноз: {v}°{sky}.', 'street.note': 'Небо и прогноз — из интернета, цифры — с датчиков дома',
  'street.noSensor': 'Датчик в тени не отвечает — температура по прогнозу',
};
const en: Record<keyof typeof ru, string> = {
  'street.where': 'Outside', 'street.shade': 'in the shade', 'street.bySensor': 'street sensor', 'street.byForecast': 'forecast',
  'street.sun': 'In the sun', 'street.overShade': '+{v}° over the shade', 'street.night': 'not shown at night',
  'street.hum': 'Humidity', 'street.damp': 'damp', 'street.dry': 'dry', 'street.normal': 'normal',
  'street.pres': 'Pressure', 'street.mm': 'mmHg', 'street.up': 'rising', 'street.down': 'falling', 'street.downFast': 'falling fast — bad weather likely', 'street.steady': 'steady',
  'street.day': 'Last 24 h', 'street.minMax': 'min · max',
  'street.sensors': 'Street sensors', 'street.shadeSide': 'Shaded side', 'street.sunSide': 'Sunny side',
  'street.forecast': 'Forecast: {v}°{sky}.', 'street.note': 'Sky and forecast from the internet, numbers from the house sensors',
  'street.noSensor': 'The shade sensor is silent — temperature from the forecast',
};
const ro: Record<keyof typeof ru, string> = {
  'street.where': 'Afară', 'street.shade': 'la umbră', 'street.bySensor': 'senzor afară', 'street.byForecast': 'după prognoză',
  'street.sun': 'La soare', 'street.overShade': '+{v}° față de umbră', 'street.night': 'noaptea nu se arată',
  'street.hum': 'Umiditate', 'street.damp': 'umed', 'street.dry': 'uscat', 'street.normal': 'normal',
  'street.pres': 'Presiune', 'street.mm': 'mm Hg', 'street.up': 'crește', 'street.down': 'scade', 'street.downFast': 'scade rapid — vreme rea', 'street.steady': 'stabilă',
  'street.day': 'Ultimele 24 h', 'street.minMax': 'min · max',
  'street.sensors': 'Senzori afară', 'street.shadeSide': 'Partea umbrită', 'street.sunSide': 'Partea însorită',
  'street.forecast': 'Prognoză: {v}°{sky}.', 'street.note': 'Cerul și prognoza — de pe internet, cifrele — de la senzorii casei',
  'street.noSensor': 'Senzorul de la umbră nu răspunde — temperatura după prognoză',
};
export const wordsStreet = { ru, en, ro };
