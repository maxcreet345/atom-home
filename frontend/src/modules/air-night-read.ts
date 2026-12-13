/* H-03: last night's CO₂ for the «Воздух» tile and sheet (model/air-night.ts). One read per host for both, at most every 12 minutes, only in the
 * morning hours the line is said and only with a connection; a host that cannot answer (an older HA, the preview without its fake answer) says
 * nothing — the line is simply not there. */
import { useEffect, useRef, useState } from 'preact/hooks';
import type { Host } from '../runtime/host.ts';
import { nightPeak, nightRequest, nightWindow, type NightPeak, type NightSensor } from '../model/air-night.ts';

const EVERY = 12 * 60000;
interface Read { key: string; at: number; value: NightPeak | null; busy: boolean }
const READS = new WeakMap<Host, Read>();
const LISTEN = new WeakMap<Host, Set<() => void>>();
const listeners = (host: Host) => { let l = LISTEN.get(host); if (!l) LISTEN.set(host, l = new Set()); return l; };

function readNight(host: Host, sensors: NightSensor[]): void {
  const w = nightWindow(Date.now(), host.timeZone);
  if (!w || !sensors.length || !host.ws || !host.online || (typeof document !== 'undefined' && document.hidden)) return;
  const ids = sensors.map(s => s.entity), key = `${[...ids].sort().join(',')}|${w.start}`, old = READS.get(host);
  if (old && old.key === key && (old.busy || Date.now() - old.at < EVERY)) return;
  // a failed read keeps what this night's last good read said, and is tried again after the same pause
  const kept = old?.key === key ? old.value : null, mark: Read = { key, at: Date.now(), value: kept, busy: true };
  READS.set(host, mark);
  const done = (value: NightPeak | null) => { if (READS.get(host) !== mark) return; READS.set(host, { key, at: Date.now(), value, busy: false }); listeners(host).forEach(f => f()); };
  host.ws(nightRequest(ids, w)).then(raw => done(nightPeak(raw, sensors, w)), () => done(kept));
}

/** The stuffy night to say now, or null (no such night, not the hour, or the house could not tell). */
export function useNightPeak(host: Host, sensors: NightSensor[]): NightPeak | null {
  const [, redraw] = useState(0), latest = useRef(sensors); latest.current = sensors;
  const idsKey = sensors.map(s => s.entity).sort().join(',');
  useEffect(() => {
    const on = () => redraw(n => n + 1); listeners(host).add(on);
    readNight(host, latest.current);
    const timer = setInterval(() => { readNight(host, latest.current); on(); /* noon ends the line even when nothing else draws */ }, 60000);
    return () => { listeners(host).delete(on); clearInterval(timer); };
  }, [host, idsKey, host.online]);
  const w = nightWindow(Date.now(), host.timeZone), r = READS.get(host);
  if (!w || !r?.value || !r.key.endsWith(`|${w.start}`)) return null;
  // the room's sensor may have gone from the house since the read
  return sensors.some(s => s.entity === r.value!.entity) ? { ...r.value, room: sensors.find(s => s.entity === r.value!.entity)!.room } : null;
}
