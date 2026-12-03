import type { T, Key } from '../i18n/index.ts';
/** UX-05 of the audit of 17.11.2026: the setting names Zigbee2MQTT and Tuya give in English («Power-on behavior», «Child lock», «Toggle») in the
 *  panel's language; a name the dictionary does not know stays as the owner or the integration wrote it. */
export const human = (name: string, t: T) => {
  const slug = name.trim().toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, ''); if (!slug) return name;
  const look = (x: string) => { const k = `hn.${x}` as Key, v = t(k); return v === k ? null : v; };
  // a relay's channel («External trigger mode l2», «… channel 2 l2») is the same setting of one of its lines: the setting's name and the line
  const line = /^(.+?)(?:_channel_\d+)?_(l\d)$/.exec(slug), base = line ? look(line[1]) : null;
  return look(slug) ?? (base ? `${base} · ${line![2].toUpperCase()}` : name);
};
