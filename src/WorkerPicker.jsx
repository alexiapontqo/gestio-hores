import { useMemo, useRef, useState } from 'react';
import { fullName, sortWorkers } from './util.js';

const nrm = (x) => String(x || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

// Triar un treballador escrivint el nom (com un desplegable, però amb cerca)
export default function WorkerPicker({ workers, value, onChange, label = fullName, extra, allLabel, placeholder = 'Escriu un nom', ariaLabel = 'Treballador', disabled }) {
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(false);
  const [hi, setHi] = useState(0);
  const listRef = useRef(null);
  const sorted = useMemo(() => sortWorkers(workers), [workers]);
  const sel = sorted.find((w) => w.id === value);
  const nq = nrm(q.trim());
  const opts = [...(allLabel && !nq ? [{ id: '', all: true }] : []), ...sorted.filter((w) => !nq || nrm(label(w)).includes(nq) || nrm(fullName(w)).includes(nq))];
  const pick = (id) => { onChange(id); setOpen(false); setQ(''); };
  function key(e) {
    if (e.key === 'ArrowDown') { e.preventDefault(); setOpen(true); setHi((h) => Math.min(h + 1, opts.length - 1)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setHi((h) => Math.max(h - 1, 0)); }
    else if (e.key === 'Enter') { if (open && opts[hi]) { e.preventDefault(); pick(opts[hi].id); } }
    else if (e.key === 'Escape') { setOpen(false); setQ(''); }
  }
  const shown = open ? q : sel ? label(sel) : allLabel || '';
  return (
    <div className="wpick">
      <input
        type="text"
        role="combobox"
        aria-expanded={open}
        aria-autocomplete="list"
        aria-label={ariaLabel}
        value={shown}
        placeholder={sel ? label(sel) : placeholder}
        disabled={disabled}
        onFocus={() => { setOpen(true); setQ(''); setHi(0); }}
        onBlur={() => setTimeout(() => { setOpen(false); setQ(''); }, 120)}
        onChange={(e) => { setQ(e.target.value); setHi(0); setOpen(true); }}
        onKeyDown={key}
      />
      {open && (
        <ul className="wpick-list" role="listbox" ref={listRef}>
          {opts.slice(0, 100).map((w, i) => (
            <li key={w.id || 'all'} role="option" aria-selected={w.id === value} className={`${i === hi ? 'hi' : ''} ${w.id === value ? 'sel' : ''}`} onMouseDown={(e) => { e.preventDefault(); pick(w.id); }} onMouseEnter={() => setHi(i)}>
              {w.all ? allLabel : label(w)}
              {!w.all && extra && extra(w) ? <small>{extra(w)}</small> : null}
            </li>
          ))}
          {!opts.length && <li className="none">Cap treballador amb aquest nom</li>}
        </ul>
      )}
    </div>
  );
}
