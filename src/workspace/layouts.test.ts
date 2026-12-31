import { beforeEach, describe, expect, it } from 'vitest';
import { DEFAULT_WORKSPACE, setTab, splitRight } from './model';
import { deleteLayout, loadLayouts, openLayout, saveLayout } from './layouts';

const mem = new Map<string, string>();
beforeEach(() => {
  mem.clear();
  globalThis.localStorage = {
    getItem: (k: string) => mem.get(k) ?? null,
    setItem: (k: string, v: string) => { mem.set(k, v); },
    removeItem: (k: string) => { mem.delete(k); },
  } as Storage;
});

describe('layouts', () => {
  it('saves the panes and the panel orders, and opens them again', () => {
    const ws = setTab(splitRight(DEFAULT_WORKSPACE, { col: 0, row: 0 }), { col: 1, row: 0 }, 'vision');
    localStorage.setItem('smabo-drive-order', JSON.stringify(['camera', 'joystick']));
    saveLayout('neck', ws);
    localStorage.setItem('smabo-drive-order', JSON.stringify(['joystick']));

    const [l] = loadLayouts();
    const opened = openLayout(l);
    expect(opened.columns.map(c => c.panes.map(p => p.tab))).toEqual(ws.columns.map(c => c.panes.map(p => p.tab)));
    expect(JSON.parse(localStorage.getItem('smabo-drive-order')!)).toEqual(['camera', 'joystick']);
  });

  it('replaces a layout of the same name, and deletes by name', () => {
    saveLayout('a', DEFAULT_WORKSPACE);
    saveLayout('a', DEFAULT_WORKSPACE);
    saveLayout('b', DEFAULT_WORKSPACE);
    expect(loadLayouts().map(l => l.name)).toEqual(['a', 'b']);
    expect(deleteLayout('a').map(l => l.name)).toEqual(['b']);
  });
});
