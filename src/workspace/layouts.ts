// Named layouts: the panes and their tabs, and the panel orders in the tabs
// (Drive, Servo, Sensors), saved under a name and opened again in one step.
// Kept in localStorage on this browser.
import { parseWorkspace, serializeWorkspace, type Workspace } from './model';

const KEY = 'smabo-web.layouts';
/** the drag orders a layout keeps (hooks/useDragOrder) */
export const ORDER_KEYS = ['smabo-drive-order', 'smabo-arm-order', 'smabo-sensors-order'] as const;

export interface Layout {
  name: string;
  workspace: unknown;                       // serializeWorkspace's output
  orders: Record<string, string[]>;
}

export function loadLayouts(): Layout[] {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? '[]') as unknown;
    return Array.isArray(v) ? v.filter((l): l is Layout => !!l && typeof (l as Layout).name === 'string') : [];
  } catch {
    return [];
  }
}

function store(list: Layout[]) {
  try { localStorage.setItem(KEY, JSON.stringify(list)); } catch { /* ignore */ }
}

/** Save (or replace, by name) the current layout; returns the new list. */
export function saveLayout(name: string, ws: Workspace): Layout[] {
  const orders: Record<string, string[]> = {};
  for (const k of ORDER_KEYS) {
    try {
      const v = JSON.parse(localStorage.getItem(k) ?? 'null') as unknown;
      if (Array.isArray(v)) orders[k] = v.filter((x): x is string => typeof x === 'string');
    } catch { /* not saved */ }
  }
  const list = [...loadLayouts().filter(l => l.name !== name), { name, workspace: serializeWorkspace(ws), orders }];
  store(list);
  return list;
}

export function deleteLayout(name: string): Layout[] {
  const list = loadLayouts().filter(l => l.name !== name);
  store(list);
  return list;
}

/** The workspace of a layout, after writing its panel orders back to localStorage. */
export function openLayout(l: Layout): Workspace {
  for (const k of ORDER_KEYS) {
    try {
      if (l.orders?.[k]) localStorage.setItem(k, JSON.stringify(l.orders[k]));
      else localStorage.removeItem(k);
    } catch { /* ignore */ }
  }
  return parseWorkspace(l.workspace);
}
