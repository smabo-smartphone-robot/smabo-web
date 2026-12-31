// The driver of a part and the settings it tells (driverSchema.ts), with their
// own Save button. Changing the driver (but the LiDAR's), and the settings
// marked "reboot", make smabo-mcu reboot when they are saved.
import React, { useEffect, useMemo, useState } from 'react';
import { mcu } from '../../ws/mcu';
import { useServer } from '../../store/useServer';
import { DraftNum, DraftStr, McuSaveBar, useMcuDraft } from './McuDraft';
import {
  itemErrors, labelOf, parseSchema, partItems, patchAt, shown, typed, valueAt,
  type SchemaItem, type SchemaPart,
} from './driverSchema';
import type { Obj } from './mcuForm';
import { tr } from '../../i18n';
import { StatusIcon } from '../../components/StatusIcon';

/** smabo-mcu's /config/schema; null before it comes, or when the firmware has none (then the fixed fields stay).
 *  Asked again when a driver in the settings changes. */
export function useDriverSchema(cfg: Obj | null): SchemaPart[] | null {
  const [parts, setParts] = useState<SchemaPart[] | null>(null);
  const drivers = cfg ? JSON.stringify(driversIn(cfg)) : '';
  useEffect(() => {
    if (!drivers) return;
    let live = true;
    mcu.request('GET', '/config/schema')
      .then(raw => { if (live) setParts(parseSchema(raw)); })
      .catch(() => { if (live) setParts(null); });
    return () => { live = false; };
  }, [drivers]);
  return parts;
}

/** The driver names in the settings (and the sensors and servos there): when they change, the schema does. */
function driversIn(cfg: Obj): unknown[] {
  const at = (k: string) => valueAt(cfg, k);
  const named = (o: unknown) => (o && typeof o === 'object'
    ? Object.entries(o as Obj).map(([n, v]) => [n, v && typeof v === 'object' ? (v as Obj)['driver'] : undefined])
    : []);
  return [at('dc.driver'), at('encoder.driver'), at('lidar.driver'), at('servos.driver'),
          named(at('servos.joints')), named(at('sensors')), named(at('batteries'))];
}

const lbl: React.CSSProperties = { fontSize: 'var(--t-xs)', color: 'var(--dim)', whiteSpace: 'nowrap' };
const grid: React.CSSProperties = {
  display: 'grid', gridTemplateColumns: 'max-content auto', columnGap: 16, rowGap: 8, alignItems: 'center', marginBottom: 8,
};

/** One field for an item, writing to [edit]. */
export function ItemField({ item, value, label, err, edit, w = 70 }: {
  item: SchemaItem; value: unknown; label: string; err?: string; edit: (v: unknown) => void; w?: number | string;
}) {
  if (item.type === 'bool') {
    return <input type="checkbox" aria-label={label} checked={value === true} onChange={e => edit(e.target.checked)} />;
  }
  if (item.type === 'int' || item.type === 'float' || item.type === 'pin') {
    return <DraftNum value={value} def={0} isInt={item.type !== 'float'} w={w} label={label} err={err} onChange={edit} />;
  }
  return <DraftStr value={shown(item, value)} w={typeof w === 'number' ? Math.max(w, 110) : 110} label={label} err={err}
    onChange={t => edit(typed(item, t))} />;
}

/** A part: which driver, and its settings. */
export function DriverSettings({ part, cfg, title }: { part: SchemaPart; cfg: Obj; title?: string }) {
  const items = useMemo(() => partItems(part), [part]);
  const check = useMemo(() => (c: Obj) => itemErrors(c, items, i => labelOf(part, i)), [items, part]);
  const d = useMcuDraft(cfg, check);
  const removeConfig = useServer(st => st.removeConfig);
  const choices = part.drivers.includes(part.driver) ? part.drivers : [part.driver, ...part.drivers];
  const driverNow = String(valueAt(d.cfg, part.driverKey) ?? part.driver);
  const changedDriver = driverNow !== part.driver;
  // smabo-mcu changes lidar.driver without restarting; every other driver needs a restart
  const hot = part.part === 'lidar';
  const reboots = (changedDriver && !hot) || items.some(i => i.reboot && JSON.stringify(valueAt(d.cfg, i.key)) !== JSON.stringify(valueAt(cfg, i.key)));
  return (
    <div style={{ margin: '4px 0 10px' }}>
      <div style={grid}>
        <span style={lbl}>{title ?? tr('driver')}</span>
        <span style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
          <select aria-label={`${part.part} driver`} value={driverNow} style={{ fontSize: 'var(--t-xs)' }}
            onChange={e => d.edit(patchAt(part.driverKey, e.target.value))}>
            {choices.map(n => <option key={n} value={n}>{n}</option>)}
          </select>
          {part.part.startsWith('sensors.') && (
            <button style={{ fontSize: 'var(--t-xs)' }} title={tr('Remove this sensor from the settings')}
              onClick={() => { if (confirm(tr('Delete "{name}"?', { name: part.part.slice(8) }))) removeConfig(patchAt(part.part, null)); }}>×</button>
          )}
        </span>
        {!changedDriver && items.map(it => (
          <React.Fragment key={it.key}>
            <span style={lbl} title={[it.help, it.reboot ? tr('Changing it restarts smabo-mcu.') : ''].filter(Boolean).join(' / ') || undefined}>
              {labelOf(part, it)}{it.unit ? ` (${it.unit})` : ''}{it.reboot ? <> <StatusIcon kind="warn" label={tr('Changing it restarts smabo-mcu.')} /></> : ''}
            </span>
            <ItemField item={it} value={valueAt(d.cfg, it.key)} label={it.key} err={d.errorAt(it.key)}
              edit={v => d.edit(patchAt(it.key, v))} />
          </React.Fragment>
        ))}
      </div>
      {!changedDriver && part.settings === null && (
        <div className="expr-hint" style={{ marginBottom: 6 }}>
          {tr('This driver does not tell its settings (SETTINGS). Write them in config.json.')}
        </div>
      )}
      {changedDriver && (
        <div className="expr-hint" style={{ marginBottom: 6 }}>
          {hot ? tr('The new driver\'s settings show after it is saved.') : tr('The new driver\'s settings show after smabo-mcu restarts.')}</div>
      )}
      {reboots && d.dirty && (
        <div style={{ fontSize: 'var(--t-xs)', color: 'var(--orange)' }}>{tr('Saving restarts smabo-mcu.')}</div>
      )}
      {(items.length > 0 || d.dirty) && <McuSaveBar d={d} />}
    </div>
  );
}
