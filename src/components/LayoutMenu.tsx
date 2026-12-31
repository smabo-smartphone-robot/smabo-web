import { useState } from 'react';
import { LayoutGrid } from 'lucide-react';
import { tr } from '../i18n';
import { useWorkspace } from '../workspace/useWorkspace';
import { deleteLayout, loadLayouts, openLayout, saveLayout, type Layout } from '../workspace/layouts';
import { ORDER_RELOAD_EVENT } from '../hooks/useDragOrder';

// Saved layouts (panes, tabs and panel orders) by name: save the current one, open or delete one.
export function LayoutMenu() {
  const [list, setList] = useState<Layout[]>(loadLayouts);
  const [name, setName] = useState('');
  const replace = useWorkspace(s => s.replace);

  const save = () => {
    const n = name.trim();
    if (!n) return;
    const { columns, widths, nextId } = useWorkspace.getState();
    setList(saveLayout(n, { columns, widths, nextId }));
    setName('');
  };
  const open = (l: Layout) => {
    replace(openLayout(l));
    window.dispatchEvent(new Event(ORDER_RELOAD_EVENT));
  };

  return (
    <div className="layout-menu" role="group" aria-label={tr('Layouts')}>
      <LayoutGrid size={14} strokeWidth={1.75} aria-hidden />
      {list.map(l => (
        <span key={l.name} className="layout-chip">
          <button onClick={() => open(l)} title={tr('Open this layout')}>{l.name}</button>
          <button className="layout-del" onClick={() => setList(deleteLayout(l.name))}
            title={tr('Delete this layout')} aria-label={tr('Delete this layout')}>×</button>
        </span>
      ))}
      <input type="text" value={name} onChange={e => setName(e.target.value)} placeholder={tr('Name of this layout')}
        style={{ width: 130 }} onKeyDown={e => { if (e.key === 'Enter') save(); }} />
      <button onClick={save} disabled={!name.trim()}>{tr('Save layout')}</button>
    </div>
  );
}
