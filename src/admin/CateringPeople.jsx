import { useState } from 'react';
import { call } from '../api.js';
import { useToast } from '../ui.jsx';
import { cmp, tipusLabel } from '../util.js';

const nrm = (x) => String(x || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
export const veuCaterings = (w) => w.actiu !== false && !w.baixa && (w.tipus === 'extra' || (typeof w.fa_catering === 'boolean' ? w.fa_catering : !!(w.tipus && w.tipus !== 'fix')));

// Qui va a un càtering: confirmats a dalt i, a sota, tothom per afegir-lo directament (amb la seva resposta)
export default function CateringPeople({ catering, disp, workers, names, onChanged }) {
  const toast = useToast();
  const [q, setQ] = useState('');
  const [busy, setBusy] = useState(null);
  const mine = disp.filter((d) => d.catering === catering.id);
  const recOf = (id) => mine.find((d) => d.treballador === id);
  const nm = (id) => names.get(id) || '(eliminat)';
  const conf = mine.filter((d) => d.confirmat).map((d) => d.treballador).sort((a, b) => cmp(nm(a), nm(b)));

  async function set(treballador, estat, msg) {
    setBusy(treballador);
    try {
      await call('a_cat_confirm', { catering: catering.id, treballador, estat });
      toast(msg);
      await onChanged();
    } catch (e) {
      toast(e.message, 'err');
    }
    setBusy(null);
  }

  const rank = (w) => { const r = recOf(w.id); return r?.estat === 'si' ? 0 : !r && veuCaterings(w) ? 1 : r?.estat === 'no' ? 3 : 2; };
  const label = (w) => { const r = recOf(w.id); return r?.estat === 'si' ? ['Disponible', 'amber'] : r?.estat === 'no' ? ['No disponible', 'gray'] : veuCaterings(w) ? ['Sense resposta', ''] : [tipusLabel(w.tipus) || 'Fix', 'blue']; };
  const nq = nrm(q.trim());
  const cands = workers
    .filter((w) => w.actiu !== false && !w.baixa && !conf.includes(w.id))
    .filter((w) => !nq || nrm(nm(w.id)).includes(nq))
    .sort((a, b) => rank(a) - rank(b) || cmp(nm(a.id), nm(b.id)));
  const n = { si: mine.filter((d) => d.estat === 'si' && !d.confirmat).length, no: mine.filter((d) => d.estat === 'no' && !d.confirmat).length };

  return (
    <div className="catp">
      <div className="sect">
        <h3>Hi van ({conf.length})</h3>
        {conf.length ? conf.map((id) => (
          <div className="ch" key={id}>
            <span className="wname">{nm(id)}<small>{recOf(id)?.afegit_per === 'admin' ? 'Afegit per administració' : 'Havia dit que estava disponible'}</small></span>
            <button className="btn xs ghost" disabled={busy === id} onClick={() => set(id, 'pendent', 'Tret del càtering')}>Treure</button>
          </div>
        )) : <p className="muted sm">Encara no hi ha ningú. Afegeix-los a sota.</p>}
      </div>
      <div className="sect">
        <h3>Afegir gent</h3>
        <p className="muted xs">{n.si} disponibles, {n.no} no disponibles. Pots afegir qualsevol treballador, encara que no s'hagi apuntat.</p>
        <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Cerca un nom" aria-label="Cerca un treballador" />
        <div className="catp-list">
          {cands.map((w) => {
            const [t, cls] = label(w);
            return (
              <div className="ch" key={w.id}>
                <span className="wname">{nm(w.id)} <span className={`tag ${cls}`}>{t}</span></span>
                <button className={`btn xs ${recOf(w.id)?.estat === 'si' ? 'main' : ''}`} disabled={busy === w.id} onClick={() => set(w.id, 'confirmat', `${nm(w.id)} afegit`)}>{recOf(w.id)?.estat === 'si' ? 'Confirmar' : 'Afegir'}</button>
              </div>
            );
          })}
          {!cands.length && <p className="muted sm">Cap treballador amb aquest nom.</p>}
        </div>
      </div>
    </div>
  );
}
