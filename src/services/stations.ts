import { AirOsSnapshot } from './real';

export interface AirOsStation {
  id: string;
  name: string;
  mac: string;
  ip: string;
  txSignal: string;
  rxSignal: string;
  noise: string;
  latency: string;
  distance: string;
  txRate: string;
  rxRate: string;
  ccq: string;
  connectedFor: string;
  raw: Record<string, unknown>;
}

type FlatEntry = { key: string; value: unknown };
const MAC_RE = /\b(?:[0-9a-f]{2}[:-]){5}[0-9a-f]{2}\b/i;

function flatten(value: unknown, prefix = ''): FlatEntry[] {
  if (value === null || value === undefined) return [];
  if (Array.isArray(value)) return value.flatMap((item, index) => flatten(item, prefix ? `${prefix}.${index}` : String(index)));
  if (typeof value !== 'object') return [{ key: prefix.toLowerCase(), value }];
  return Object.entries(value as Record<string, unknown>).flatMap(([key, item]) =>
    flatten(item, prefix ? `${prefix}.${key}` : key));
}

function text(value: unknown): string {
  if (value === null || value === undefined || typeof value === 'object') return '';
  const result = String(value).trim();
  return !result || /^(?:unknown|n\/a|null|undefined|-)$/i.test(result) ? '' : result;
}

function pick(entries: FlatEntry[], patterns: RegExp[]): string {
  for (const pattern of patterns) {
    const match = entries.find(({ key, value }) => pattern.test(key) && text(value));
    if (match) return text(match.value);
  }
  return '';
}

function normalizeMac(value: string): string {
  return value.replace(/-/g, ':').toUpperCase();
}

function toStation(record: Record<string, unknown>): AirOsStation | null {
  const entries = flatten(record);
  const macEntry = entries.find(({ key, value }) => /(?:^|\.)(?:mac|macaddr|macaddress|stationmac|sta_mac|address)(?:$|\.)/i.test(key) && MAC_RE.test(text(value)));
  const macValue = macEntry ? text(macEntry.value).match(MAC_RE)?.[0] : entries.map(({ value }) => text(value).match(MAC_RE)?.[0]).find(Boolean);
  if (!macValue) return null;

  const mac = normalizeMac(macValue);
  const name = pick(entries, [/(?:^|\.)(?:devicename|hostname|stationname|name)(?:$|\.)/i]) || 'اسم غير متاح';
  const ip = pick(entries, [/(?:lastip|ipaddress|remoteip|stationip|clientip|ip_addr|ip)(?:$|\.)/i]);
  const txSignal = pick(entries, [/(?:txsignal|signal_tx|tx_signal)(?:$|\.)/i]);
  const rxSignal = pick(entries, [/(?:rxsignal|signal_rx|rx_signal)(?:$|\.)/i]);
  const signal = pick(entries, [/(?:signal|rssi)(?:$|\.)/i]);
  const noise = pick(entries, [/(?:noise|noisefloor|noise_floor)(?:$|\.)/i]);
  const latency = pick(entries, [/(?:latency|ping|delay)(?:$|\.)/i]);
  const distance = pick(entries, [/(?:distance|dist)(?:$|\.)/i]);
  const txRate = pick(entries, [/(?:txrate|tx_rate|txrx_mbps|txrxrate)(?:$|\.)/i]);
  const rxRate = pick(entries, [/(?:rxrate|rx_rate)(?:$|\.)/i]);
  const ccq = pick(entries, [/(?:ccq|txccq)(?:$|\.)/i]);
  const connectedFor = pick(entries, [/(?:connectiontime|connectedfor|uptime|timeconnected)(?:$|\.)/i]);

  return {
    id: mac,
    name,
    mac,
    ip,
    txSignal: txSignal || signal,
    rxSignal: rxSignal || signal,
    noise,
    latency,
    distance,
    txRate,
    rxRate,
    ccq,
    connectedFor,
    raw: record,
  };
}

/**
 * airOS firmware does not expose one documented station schema across generations.
 * Inspect array records and retain only objects that contain a recognizable station MAC.
 * This deliberately avoids treating arbitrary nested config objects as client stations.
 */
export function extractStations(snapshot: AirOsSnapshot): AirOsStation[] {
  const stations = new Map<string, AirOsStation>();
  const visit = (value: unknown) => {
    if (!value || typeof value !== 'object') return;
    if (Array.isArray(value)) {
      for (const item of value) {
        if (item && typeof item === 'object' && !Array.isArray(item)) {
          const station = toStation(item as Record<string, unknown>);
          if (station) stations.set(station.id, station);
        }
        visit(item);
      }
      return;
    }
    for (const child of Object.values(value as Record<string, unknown>)) visit(child);
  };
  visit(snapshot.status);
  visit(snapshot.publicInfo);
  return [...stations.values()];
}

export function getSnapshotValue(snapshot: AirOsSnapshot, patterns: RegExp[]): string {
  const entries = [...flatten(snapshot.status), ...flatten(snapshot.publicInfo)];
  return pick(entries, patterns);
}
