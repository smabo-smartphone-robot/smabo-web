// What each part's driver lets set, as smabo-mcu tells it (GET /config/schema;
// smabo-mcu's config_schema.py). The settings screen builds fields from it, so a
// driver of the user's own shows its settings without changing this screen.
// Older firmware has no /config/schema: then the fixed fields are shown.
import type { FieldError, Obj } from './mcuForm';
import { typedNum } from './mcuForm';

export type ItemType = 'int' | 'float' | 'str' | 'bool' | 'pin' | 'pins';

export interface SchemaItem {
  /** Where it is in the settings, dotted (e.g. "dc.pins.stby"). */
  key: string;
  type: ItemType;
  min?: number;
  max?: number;
  unit?: string;
  help?: string;
  /** A change makes smabo-mcu reboot. */
  reboot?: boolean;
}

export interface SchemaPart {
  /** "dc", "encoder", "lidar", "servos", "servos.joints.<name>" or "sensors.<name>". */
  part: string;
  kind: string;
  /** Where the driver's name is in the settings. */
  driverKey: string;
  driver: string;
  /** The drivers on the microcontroller. */
  drivers: string[];
  /** null: the driver tells nothing (or does not load). */
  settings: SchemaItem[] | null;
}

const TYPES: ItemType[] = ['int', 'float', 'str', 'bool', 'pin', 'pins'];
const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : undefined);
const str = (v: unknown) => (typeof v === 'string' && v ? v : undefined);

function parseItem(raw: unknown): SchemaItem | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Obj;
  const key = str(r['key']);
  if (!key) return null;
  const type = TYPES.includes(r['type'] as ItemType) ? (r['type'] as ItemType) : 'str';
  return {
    key, type,
    ...(num(r['min']) !== undefined && { min: num(r['min']) }),
    ...(num(r['max']) !== undefined && { max: num(r['max']) }),
    ...(str(r['unit']) && { unit: str(r['unit']) }),
    ...(str(r['help']) && { help: str(r['help']) }),
    ...(r['reboot'] === true && { reboot: true }),
  };
}

/** The parts of a /config/schema answer; null when it is not one. */
export function parseSchema(raw: unknown): SchemaPart[] | null {
  if (!raw || typeof raw !== 'object' || !Array.isArray((raw as Obj)['parts'])) return null;
  const out: SchemaPart[] = [];
  for (const p of (raw as Obj)['parts'] as unknown[]) {
    if (!p || typeof p !== 'object') continue;
    const r = p as Obj;
    const part = str(r['part']), driverKey = str(r['driver_key']);
    if (!part || !driverKey) continue;
    out.push({
      part, driverKey,
      kind: str(r['kind']) ?? '',
      driver: str(r['driver']) ?? '',
      drivers: Array.isArray(r['drivers']) ? (r['drivers'] as unknown[]).filter((d): d is string => typeof d === 'string') : [],
      settings: Array.isArray(r['settings'])
        ? (r['settings'] as unknown[]).map(parseItem).filter((i): i is SchemaItem => i !== null)
        : null,
    });
  }
  return out;
}

/** The value at a dotted path. */
export function valueAt(cfg: Obj, key: string): unknown {
  let node: unknown = cfg;
  for (const k of key.split('.')) {
    if (!node || typeof node !== 'object' || Array.isArray(node)) return undefined;
    node = (node as Obj)[k];
  }
  return node;
}

/** A patch that sets one dotted path. */
export function patchAt(key: string, value: unknown): Obj {
  return key.split('.').reduceRight<unknown>((v, k) => ({ [k]: v }), value) as Obj;
}

/** What was typed, as the item's type: a number, a list of pins, or the text when it is not one yet. */
export function typed(item: SchemaItem, text: string): unknown {
  if (item.type === 'int' || item.type === 'pin') return typedNum(text, true);
  if (item.type === 'float') return typedNum(text);
  if (item.type === 'pins') {
    const parts = text.split(/[\s,[\]]+/).filter(Boolean);
    const pins = parts.map(p => Number(p));
    return parts.length > 0 && pins.every(p => Number.isInteger(p)) ? pins : text;
  }
  return text;
}

/** How a value is shown in its field. */
export function shown(item: SchemaItem, v: unknown): string {
  if (v === undefined || v === null) return '';
  if (item.type === 'pins' && Array.isArray(v)) return v.join(', ');
  return String(v);
}

const NOT_NUMBER = 'Enter a number.';
const OUT_OF_RANGE = 'This value cannot be used.';

/** The problems of the values in [cfg] for [items]; values smabo-mcu did not send are left alone. */
export function itemErrors(cfg: Obj, items: SchemaItem[], name = (i: SchemaItem) => i.key): FieldError[] {
  const out: FieldError[] = [];
  for (const it of items) {
    const v = valueAt(cfg, it.key);
    if (v === undefined || it.type === 'str' || it.type === 'bool') continue;
    const values = it.type === 'pins' ? (Array.isArray(v) ? v : [v]) : [v];
    for (const x of values) {
      const isNum = typeof x === 'number' && (it.type === 'float' || Number.isInteger(x));
      if (!isNum) { out.push({ path: it.key, name: name(it), message: NOT_NUMBER }); break; }
      const lo = it.min ?? (it.type === 'pin' || it.type === 'pins' ? -1 : undefined);
      if ((lo !== undefined && x < lo) || (it.max !== undefined && x > it.max)) {
        out.push({ path: it.key, name: name(it), message: OUT_OF_RANGE }); break;
      }
    }
  }
  return out;
}

/** The parts shown in a section of the screen. */
export function partsOf(parts: SchemaPart[], section: 'dc' | 'encoder' | 'lidar' | 'servos' | 'sensors' | 'batteries'): SchemaPart[] {
  if (section === 'servos') return parts.filter(p => p.part === 'servos' || p.part.startsWith('servos.joints.'));
  if (section === 'sensors') return parts.filter(p => p.part.startsWith('sensors.'));
  if (section === 'batteries') return parts.filter(p => p.part.startsWith('batteries.'));
  return parts.filter(p => p.part === section);
}

/** A part's own settings: for the servos, without the ones in each joint's entry (those go in the table). */
export function partItems(p: SchemaPart): SchemaItem[] {
  return (p.settings ?? []).filter(i => !i.key.startsWith('servos.joints.'));
}

/** The settings in each servo's entry: joint → its keys (e.g. "channel"), from the drivers in use. */
export function jointKeys(parts: SchemaPart[]): Record<string, SchemaItem[]> {
  const out: Record<string, SchemaItem[]> = {};
  for (const p of partsOf(parts, 'servos')) {
    for (const it of p.settings ?? []) {
      const m = /^servos\.joints\.([^.]+)\.(.+)$/.exec(it.key);
      if (m) (out[m[1]] ??= []).push({ ...it, key: m[2] });
    }
  }
  return out;
}

/** A field's label: its key without the part's own prefix (e.g. "pins.stby" in dc). */
export function labelOf(p: SchemaPart, it: SchemaItem): string {
  const prefix = p.part.includes('.') ? p.part + '.' : '';
  if (prefix && it.key.startsWith(prefix)) return it.key.slice(prefix.length);
  if (it.key.startsWith(p.part + '.')) return it.key.slice(p.part.length + 1);
  return it.key;
}
