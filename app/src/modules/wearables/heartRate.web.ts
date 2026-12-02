import { create } from 'zustand';

import { useSettings } from '../../core/store/settings';
import { heartRateStats, parseHeartRate } from '../../lib/wearables';
import type { HeartRateStatus } from './heartRate';

/**
 * Live heart rate in the browser over Web Bluetooth (Chrome and Edge on Android, Windows, macOS and
 * ChromeOS), from watches that broadcast heart rate and chest straps. The browser shows its own list
 * of nearby sensors, so choosing one connects straight away. Safari and Firefox don't offer Web
 * Bluetooth; there the phone app reads heart rate instead.
 */

export type { HeartRateStatus };

interface HeartRateState {
  status: HeartRateStatus;
  bpm: number | null;
  found: { id: string; name: string }[];
  error: string | null;
}

export const useHeartRate = create<HeartRateState>(() => ({ status: 'idle', bpm: null, found: [], error: null }));
const set = (patch: Partial<HeartRateState>) => useHeartRate.setState(patch);

/* The parts of Web Bluetooth used here; TypeScript's DOM types don't include it yet. */
interface Characteristic extends EventTarget {
  value?: DataView;
  startNotifications(): Promise<Characteristic>;
  stopNotifications(): Promise<Characteristic>;
}
interface Device extends EventTarget {
  id: string;
  name?: string;
  gatt?: { connected: boolean; connect(): Promise<{ getPrimaryService(s: string): Promise<{ getCharacteristic(c: string): Promise<Characteristic> }> }>; disconnect(): void };
}
interface Bluetooth {
  requestDevice(options: { filters: { services: string[] }[] }): Promise<Device>;
  getDevices?(): Promise<Device[]>;
}

const bluetooth = (): Bluetooth | null => (typeof navigator !== 'undefined' ? ((navigator as unknown as { bluetooth?: Bluetooth }).bluetooth ?? null) : null);

/** Whether this browser can connect to a heart rate sensor at all. */
export const webBluetoothAvailable = () => bluetooth() != null;

let device: Device | null = null;
let characteristic: Characteristic | null = null;
let session: { key: string; samples: number[] } | null = null;

const onValue = (e: Event) => {
  const view = (e.target as Characteristic).value;
  if (!view) return;
  const bytes = Array.from({ length: view.byteLength }, (_, i) => view.getUint8(i));
  const bpm = parseHeartRate(bytes);
  if (bpm == null) return;
  set({ bpm });
  session?.samples.push(bpm);
};

const onDisconnected = () => {
  characteristic = null;
  set({ bpm: null, status: session ? 'reconnecting' : 'idle' });
  // The browser keeps the permission for this sensor, so a dropped connection can be picked up again.
  if (session && device) setTimeout(() => device && connect(device, false), 3000);
};

async function connect(d: Device, remember: boolean) {
  set({ status: useHeartRate.getState().status === 'reconnecting' ? 'reconnecting' : 'connecting', error: null });
  try {
    device?.removeEventListener('gattserverdisconnected', onDisconnected);
    device = d;
    d.addEventListener('gattserverdisconnected', onDisconnected);
    const server = await d.gatt!.connect();
    const service = await server.getPrimaryService('heart_rate');
    characteristic = await service.getCharacteristic('heart_rate_measurement');
    characteristic.addEventListener('characteristicvaluechanged', onValue);
    await characteristic.startNotifications();
    set({ status: 'connected' });
    if (remember) {
      const s = useSettings.getState();
      s.set({ watch: { ...s.watch, hrDevice: { id: d.id, name: d.name ?? 'Heart rate sensor' } } });
    }
  } catch (e) {
    set({ status: 'idle', error: e instanceof Error ? `Couldn’t connect: ${e.message}` : 'Couldn’t connect' });
  }
}

/** Opens the browser's list of nearby heart rate sensors; the one chosen connects. */
export async function scanForSensors() {
  const bt = bluetooth();
  if (!bt) return set({ error: 'This browser can’t connect to Bluetooth. Use Chrome or Edge, or the Metakai Train app on your phone.' });
  set({ status: 'scanning', error: null });
  try {
    const d = await bt.requestDevice({ filters: [{ services: ['heart_rate'] }] });
    set({ found: [{ id: d.id, name: d.name ?? 'Heart rate sensor' }] });
    await connect(d, true);
  } catch (e) {
    // Closing the browser's list without choosing is not an error worth showing.
    const cancelled = e instanceof Error && /cancel|chosen|NotFoundError/i.test(`${e.name} ${e.message}`);
    set({ status: 'idle', error: cancelled ? null : e instanceof Error ? e.message : 'Couldn’t find a sensor.' });
  }
}

export function stopScan() {
  if (useHeartRate.getState().status === 'scanning') set({ status: 'idle' });
}

/** Sensors the browser already has permission for, so a reload doesn't mean choosing again. */
async function knownDevice(id: string): Promise<Device | null> {
  if (device?.id === id) return device;
  const list = await bluetooth()?.getDevices?.().catch(() => []);
  return list?.find((d) => d.id === id) ?? null;
}

export async function connectSensor(id: string, _name: string, remember = true) {
  const d = await knownDevice(id);
  if (d) await connect(d, remember);
  else await scanForSensors();
}

export async function disconnectSensor(forget: boolean) {
  characteristic?.removeEventListener('characteristicvaluechanged', onValue);
  await characteristic?.stopNotifications().catch(() => {});
  characteristic = null;
  if (device) {
    device.removeEventListener('gattserverdisconnected', onDisconnected);
    if (device.gatt?.connected) device.gatt.disconnect();
  }
  set({ status: 'idle', bpm: null });
  if (forget) {
    device = null;
    const s = useSettings.getState();
    s.set({ watch: { ...s.watch, hrDevice: null } });
  }
}

/** Starts collecting heart rate for a workout or recording from the saved sensor. */
export async function startHeartRateSession(key: string) {
  const { watch, enabledModules } = useSettings.getState();
  if (!watch.hrDevice || !enabledModules.includes('wearables')) return;
  if (session?.key !== key) session = { key, samples: [] };
  const { status } = useHeartRate.getState();
  if (status === 'connected' || status === 'connecting' || status === 'reconnecting') return;
  const d = await knownDevice(watch.hrDevice.id);
  // Without a remembered sensor the browser needs a tap to choose one; the workout screen offers it.
  if (d) connect(d, false);
}

export function endHeartRateSession(key: string): { avg: number; max: number } | null {
  if (session?.key !== key) return null;
  const stats = heartRateStats(session.samples);
  session = null;
  disconnectSensor(false);
  return stats;
}
