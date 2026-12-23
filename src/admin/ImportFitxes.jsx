import { useState } from 'react';
import { call } from '../api.js';
import { Modal, useToast } from '../ui.jsx';
import { fullName, fmtLong, sortWorkers, tipusLabel, TORN } from '../util.js';

const norm = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

function autoMatch(it, workers) {
  const full = norm([it.nom, it.cognom1].filter(Boolean).join(' '));
  const act = workers;
  let m = act.filter((w) => norm(fullName(w)) === norm([it.nom, it.cognom1, it.cognom2].filter(Boolean).join(' ')));
  if (m.length === 1) return m[0].id;
  m = act.filter((w) => norm([w.nom, w.cognom1].filter(Boolean).join(' ')) === full);
  if (m.length === 1) return m[0].id;
  for (const alt of it.alias || []) {
    m = act.filter((w) => norm(fullName(w)).startsWith(norm(alt)) || norm(w.usuari) === norm(alt));
    if (m.length === 1) return m[0].id;
  }
  if (!it.cognom1) {
    m = act.filter((w) => norm(w.nom) === norm(it.nom));
    if (m.length === 1) return m[0].id;
  }
  // Mateix nom i un cognom que comença igual (per si s'ha retocat el nom a la fitxa)
  if (it.cognom1) {
    const c1 = norm(it.cognom1);
    m = act.filter((w) => norm(w.nom) === norm(it.nom) && w.cognom1 && (norm(w.cognom1).startsWith(c1) || c1.startsWith(norm(w.cognom1))));
    if (m.length === 1) return m[0].id;
    // Mateix nom i el cognom en qualsevol part del nom complet
    m = act.filter((w) => norm(w.nom) === norm(it.nom) && norm(fullName(w)).includes(c1));
    if (m.length === 1) return m[0].id;
  }
  // En un fitxer de repàs (no toca noms) no es crea ningú si no ho diu expressament
  if (it.canviar_nom === false && it.crear !== true) return '';
  return it.crear === false ? '' : 'nou';
}

export default function ImportFitxes({ workers, onClose, onDone }) {
  const toast = useToast();
  const [file, setFile] = useState(null);
  const [rows, setRows] = useState([]);
  const [busy, setBusy] = useState(false);
  const [res, setRes] = useState(null);
  const [err, setErr] = useState('');

  async function load(e) {
    setErr('');
    const f = e.target.files?.[0];
    if (!f) return;
    try {
      const j = JSON.parse(await f.text());
      if (!Array.isArray(j.items)) throw new Error();
      setFile(j);
      setRows(j.items.map((it) => ({ it, target: autoMatch(it, workers) })));
    } catch {
      setErr('Aquest fitxer no és un fitxer de fitxes vàlid.');
    }
  }

  async function apply() {
    setBusy(true);
    try {
      const items = rows.filter((r) => r.target).map(({ it, target }) => (target === 'nou' ? { ...it, crear: true, id: undefined } : { ...it, id: target, crear: false }));
      const r = await call('a_import', { items, serveis: file.serveis || [] });
      setRes(r);
      toast('Fitxes importades');
      await onDone();
    } catch (e) {
      toast(e.message, 'err');
    }
    setBusy(false);
  }

  const sorted = sortWorkers(workers);
  const used = rows.filter((r) => r.target && r.target !== 'nou').map((r) => r.target);
  const dupTargets = used.filter((t, i) => used.indexOf(t) !== i);

  return (
    <Modal title="Importar fitxes" onClose={onClose} wide>
      {!res && (
        <>
          <p className="muted">Tria el fitxer de fitxes. Abans d'aplicar-lo, veuràs a qui s'assigna cada fitxa i ho pots canviar.</p>
          <input type="file" accept=".json,application/json" onChange={load} />
          {err && <p className="err">{err}</p>}
          {rows.length > 0 && (
            <>
              <div className="tw" style={{ maxHeight: '50vh', overflowY: 'auto' }}>
                <table>
                  <thead><tr><th>Fitxa</th><th>Treballador del programa</th><th>Tipus</th><th>Locals</th><th>Horari</th></tr></thead>
                  <tbody>
                    {rows.map((r, i) => (
                      <tr key={i}>
                        <td><strong>{[r.it.nom, r.it.cognom1].filter(Boolean).join(' ')}</strong>{r.it.nota && <div className="muted xs">{r.it.nota}</div>}</td>
                        <td>
                          <select value={r.target} onChange={(e) => setRows((rs) => rs.map((x, j) => (j === i ? { ...x, target: e.target.value } : x)))} style={{ minWidth: 200, borderColor: dupTargets.includes(r.target) ? 'var(--red)' : undefined }}>
                            <option value="">No importar</option>
                            <option value="nou">Crear treballador nou</option>
                            {sorted.map((w) => <option key={w.id} value={w.id}>{fullName(w)}{w.actiu === false ? ' (inactiu)' : ''}</option>)}
                          </select>
                        </td>
                        <td>{tipusLabel(r.it.tipus)}</td>
                        <td>{(r.it.locals || []).join(', ')}</td>
                        <td>{Object.keys(r.it.horari || {}).length ? 'Sí' : ''}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {dupTargets.length > 0 && <p className="warn">Hi ha dues fitxes assignades al mateix treballador (en vermell). Revisa-ho.</p>}
              {rows.some((r) => r.target && (r.it.canvis || []).length) && (
                <p className="info">També es posarà qui va cada dia ({rows.reduce((n, r) => n + (r.target ? (r.it.canvis || []).length : 0), 0)} canvis): extres confirmats, fixos que no venen i canvis d'hores.</p>
              )}
              {(file.serveis || []).length > 0 && (
                <div className="info">
                  També s'aplicaran {file.serveis.length} canvis de serveis:
                  <ul style={{ margin: '6px 0 0', paddingLeft: 18 }}>
                    {file.serveis.map((s, i) => <li key={i}>{fmtLong(s.dia)}, {TORN[s.torn].toLowerCase()}, {s.lloc}: {s.local_tancat ? 'el local tanca' : s.obert === false ? 'no cal gent' : `obert per apuntar-s'hi${s.nota ? ` (falta: ${s.nota})` : ''}`}</li>)}
                  </ul>
                </div>
              )}
              {file.items.every((x) => x.canviar_nom === false) ? (
                <p className="muted sm">Als treballadors que ja existeixen només se'ls canvia el que porta el fitxer: tipus, àrees, locals i què poden veure. Els noms, l'horari, la contrasenya i el sou no es toquen.</p>
              ) : (
                <p className="muted sm">Als treballadors que ja existeixen se'ls posa el nom complet, el tipus, les àrees, els locals i l'horari. No es toca la contrasenya, el preu ni el sou. Als nous se'ls crea un usuari i una contrasenya.</p>
              )}
              <div className="actions">
                <button className="btn" onClick={onClose} disabled={busy}>Cancel·lar</button>
                <button className="btn main" onClick={apply} disabled={busy || dupTargets.length > 0}>{busy ? 'Important...' : `Importar ${rows.filter((r) => r.target).length} fitxes`}</button>
              </div>
            </>
          )}
        </>
      )}
      {res && (
        <>
          <p className="info">Fet: {res.actualitzats} fitxes actualitzades, {res.creats.length} {res.creats.length === 1 ? 'treballador nou' : 'treballadors nous'}, {res.serveis} serveis{res.canvis ? ` i ${res.canvis} canvis de qui va cada dia` : ''}.</p>
          {(res.avisos || []).length > 0 && (
            <div className="reminder">
              <strong>No s'han pogut posar:</strong>
              <ul>{res.avisos.map((a) => <li key={a}>{a}</li>)}</ul>
            </div>
          )}
          {res.creats.length > 0 && (
            <>
              <p className="muted sm">Aquests són els accessos dels treballadors nous. També surten a l'Excel de fitxes.</p>
              <div className="tw"><table><thead><tr><th>Nom</th><th>Usuari</th><th>Contrasenya</th></tr></thead><tbody>
                {res.creats.map((c) => <tr key={c.id}><td>{c.nom}</td><td>{c.usuari}</td><td>{c.contrasenya}</td></tr>)}
              </tbody></table></div>
            </>
          )}
          <div className="actions"><button className="btn main" onClick={onClose}>Tancar</button></div>
        </>
      )}
    </Modal>
  );
}
