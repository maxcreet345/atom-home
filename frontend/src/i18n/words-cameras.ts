// Release «classic», step 4 (logic fixes ported from design-2026 pass 3, the Codex review and the studio's proposals): the words of the
// «cameras» area. New keys only; spread into ru.ts / en.ts / ro.ts after the main dictionary. en and ro are typed by ru (the same keys).
// Plural forms: "{n} zero/many|{n} one|{n} few|{n} many" (i18n/index.ts).
const ru = {
  // the first seconds of a camera's picture (SC-20 of the audit of 02.12.2026): «Подключаем», not «Нет связи», until the eight seconds are out
  'module.camera.connecting': 'Подключаем',
};
const en: typeof ru = {
  'module.camera.connecting': 'Connecting',
};
const ro: typeof ru = {
  'module.camera.connecting': 'Se conectează',
};
export const wordsCameras = { ru, en, ro };
