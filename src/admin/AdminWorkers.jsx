import { useMemo, useState } from 'react';
import { call } from '../api.js';
import { Empty, Field, Modal, Seg, useToast } from '../ui.jsx';
import { downloadFitxes } from '../excel.js';
import { AREES, cmp, DIES_FITXA, fullName, localCls, localCode, LOCALS_EXTRA, sortWorkers, tipusLabel, TIPUS } from '../util.js';
import ImportFitxes from './ImportFitxes.jsx';

const DEF_FLAGS = { fix: [false, false], extra_fix: [true, true], extra: [false, true] };

function Chips({ options, value, onChange, label }) {
  const toggle = (o) => onChange(value.includes(o) ? value.filter((x) => x !== o) : [...value, o]);
  return (
    <div className="chips" role="group" aria-label={label}>
      {options.map((o) => <button type="button" key={o} className={`chip ${value.includes(o) ? 'on' : ''}`} aria-pressed={value.includes(o)} onClick={() => toggle(o)}>{o}</button>)}
    </div>
  );
}

function HorariEditor({ value, onChange, llocs }) {
  const set = (d, k, v) => {
    const cur = { ...(value[d] || {}) };
    if (v === '' || v === false) delete cur[k]; else cur[k] = v;
    if (!cur.m) { delete cur.mh; }
    if (!cur.v) { delete cur.vh; delete cur.vr; }
    const next = { ...value, [d]: cur };
    if (!cur.m && !cur.v) delete next[d];
    onChange(next);
  };
  const sel = (d, k) => (
    <select value={(value[d] || {})[k] || ''} onChange={(e) => set(d, k, e.target.value)} aria-label={`${d} ${k === 'm' ? 'migdia' : 'vespre'}`}>
      <option value="">No ve</option>
      {llocs.map((l) => <option key={l} value={l}>{l}</option>)}
    </select>
  );
  return (
    <div className="hgrid">
      <span /><span className="hh">Migdia</span><span className="hh">Vespre</span>
      {DIES_FITXA.map(([d, n]) => {
        const x = value[d] || {};
        return (
          <div key={d} style={{ display: 'contents' }}>
            <span className="dn">{n}</span>
            <div className="hcell">{sel(d, 'm')}<input type="text" placeholder="hores" value={x.mh || ''} disabled={!x.m} onChange={(e) => set(d, 'mh', e.target.value)} aria-label={`${n} migdia hores`} /></div>
            <div className="hcell">{sel(d, 'v')}<input type="text" placeholder="hores" value={x.vh || ''} disabled={!x.v} onChange={(e) => set(d, 'vh', e.target.value)} aria-label={`${n} vespre hores`} />
              {x.v && <label className="rot"><input type="checkbox" checked={!!x.vr} onChange={(e) => set(d, 'vr', e.target.checked)} />Nit rotativa</label>}
            </div>
          </div>
        );
      })}
    </div>
  );
}

function WorkerForm({ initial, workers, config, onSave, onDelete, onCancel }) {
  const llocs = [...(config.restaurants || []), ...LOCALS_EXTRA];
  const [f, setF] = useState({
    nom: initial?.nom || '', cognom1: initial?.cognom1 || '', cognom2: initial?.cognom2 || '',
    usuari: initial?.usuari || '', contrasenya: initial?.contrasenya || '',
    preu_hora: initial ? String(initial.preu_hora ?? '') : '12', nota: initial?.nota || '',
    fa_restaurant: initial ? !!initial.fa_restaurant : true, fa_catering: initial ? !!initial.fa_catering : true,
    actiu: initial ? initial.actiu !== false : true,
    tipus: initial?.tipus || '', arees: initial?.arees || [], locals: initial?.locals || [], horari: initial?.horari || {},
    sou_net: initial?.sou_net || '', inici_contracte: initial?.inici_contracte || '',
    sobrenom: initial?.sobrenom || '', baixa: !!initial?.baixa,
  });
  const [userTouched, setUserTouched] = useState(!!initial);
  const [showH, setShowH] = useState(initial?.tipus === 'fix' || Object.keys(initial?.horari || {}).length > 0);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const upd = (k, v) => setF((s) => {
    const n = { ...s, [k]: v };
    if (!userTouched && (k === 'nom' || k === 'cognom1')) n.usuari = [n.nom, n.cognom1].filter(Boolean).join(' ');
    return n;
  });
  const set = (k) => (e) => upd(k, e.target.type === 'checkbox' ? e.target.checked : e.target.value);
  const setTipus = (t) => {
    const [r, c] = DEF_FLAGS[t];
    setF((s) => ({ ...s, tipus: t, fa_restaurant: r, fa_catering: c }));
    if (t === 'fix') setShowH(true);
  };
  const gen = () => {
    const used = new Set(workers.map((w) => String(w.contrasenya)));
    let p;
    do p = String(1000 + Math.floor(Math.random() * 9000)); while (used.has(p));
    upd('contrasenya', p);
  };
  async function submit(e) {
    e.preventDefault();
    setErr('');
    if (!f.nom.trim()) return setErr('Escriu el nom.');
    if (!f.usuari.trim()) return setErr('Escriu l\'usuari.');
    if (f.contrasenya.trim().length < 3) return setErr('La contrasenya ha de tenir almenys 3 caràcters.');
    if (!(Number(f.preu_hora) >= 0)) return setErr('Indica el preu per hora (pot ser 0).');
    setBusy(true);
    try {
      await onSave({ ...f, id: initial?.id, preu_hora: Number(f.preu_hora) });
    } catch (x) {
      setErr(x.message);
      setBusy(false);
    }
  }
  const extra = f.tipus === 'extra' || f.tipus === 'extra_fix';
  return (
    <form onSubmit={submit} className="plain" noValidate>
      <div className="grid3">
        <Field label="Nom"><input type="text" value={f.nom} onChange={set('nom')} autoFocus={!initial} /></Field>
        <Field label="Primer cognom"><input type="text" value={f.cognom1} onChange={set('cognom1')} /></Field>
        <Field label="Segon cognom"><input type="text" value={f.cognom2} onChange={set('cognom2')} /></Field>
      </div>
      <div className="grid2">
        <Field label="Com li dieu (opcional)" hint="Surt a la graella de serveis. Ex.: Chus, Tina, Goyo."><input type="text" value={f.sobrenom} onChange={set('sobrenom')} maxLength={30} /></Field>
        <label className="check" style={{ alignSelf: 'end' }}><input type="checkbox" checked={f.baixa} onChange={set('baixa')} />De baixa: no surt als horaris</label>
      </div>

      <div className="sect">
        <h3>Feina</h3>
        <Field label="Tipus de treballador"><Seg label="Tipus" value={f.tipus} onChange={setTipus} options={TIPUS} /></Field>
        <Field label="Àrees" hint="Marca'n més d'una si canvia d'àrea (per exemple, neteja i sala)."><Chips label="Àrees" options={AREES} value={f.arees} onChange={(v) => upd('arees', v)} /></Field>
        <Field label="Locals on treballa"><Chips label="Locals" options={llocs} value={f.locals} onChange={(v) => upd('locals', v)} /></Field>
      </div>

      <div className="sect">
        <div className="ch"><h3>Horari fix</h3>{!showH && <button type="button" className="btn xs ghost" onClick={() => setShowH(true)}>Posar horari fix</button>}</div>
        {showH ? (
          <>
            <HorariEditor value={f.horari} onChange={(v) => upd('horari', v)} llocs={llocs} />
            <p className="muted xs">El treballador veu a "El meu horari" els dies, migdia o vespre i el local, sense les hores. Nit rotativa: una d'aquestes nits fa festa per torns.</p>
          </>
        ) : <p className="muted sm">Sense horari fix.</p>}
      </div>

      <div className="sect">
        <h3>Contracte</h3>
        <div className="grid3">
          <Field label="Inici de contracte"><input type="date" value={f.inici_contracte} onChange={set('inici_contracte')} /></Field>
          <Field label="Sou net"><input type="text" value={f.sou_net} onChange={set('sou_net')} placeholder="Ex.: 1.250 € al mes" maxLength={60} /></Field>
          <Field label="Preu per hora (€)"><input type="number" inputMode="decimal" min="0" step="0.25" value={f.preu_hora} onChange={set('preu_hora')} /></Field>
        </div>
        <p className="muted xs">El sou i les observacions només els veu l'administració.</p>
      </div>

      <div className="sect">
        <h3>Accés al programa</h3>
        <div className="grid2">
          <Field label="Usuari" hint="El que escriu per entrar"><input type="text" value={f.usuari} onChange={(e) => { setUserTouched(true); set('usuari')(e); }} autoCapitalize="none" /></Field>
          <Field label="Contrasenya">
            <div style={{ display: 'flex', gap: 6 }}>
              <input type="text" value={f.contrasenya} onChange={set('contrasenya')} autoCapitalize="none" />
              <button type="button" className="btn sm" onClick={gen}>Generar</button>
            </div>
          </Field>
        </div>
        <label className="check"><input type="checkbox" checked={f.fa_restaurant} onChange={set('fa_restaurant')} />Es pot apuntar als serveis de restaurant on falta gent</label>
        <label className="check"><input type="checkbox" checked={extra || f.fa_catering} disabled={extra} onChange={set('fa_catering')} />Veu els càterings i s'hi pot apuntar{extra ? ' (els extres sempre)' : ''}</label>
        <label className="check"><input type="checkbox" checked={f.actiu} onChange={set('actiu')} />Actiu (si el desactives, ja no pot entrar)</label>
      </div>

      <div className="sect">
        <Field label="Observacions"><textarea value={f.nota} onChange={set('nota')} maxLength={1000} placeholder="Només les veus tu. Surten a l'Excel." /></Field>
      </div>

      {err && <p className="err" role="alert">{err}</p>}
      <div className="actions">
        <button type="button" className="btn" onClick={onCancel} disabled={busy}>Cancel·lar</button>
        <button type="submit" className="btn main" disabled={busy}>{busy ? 'Guardant...' : 'Guardar la fitxa'}</button>
      </div>
      {initial && <button type="button" className="link danger" onClick={onDelete} style={{ justifySelf: 'start' }}>Eliminar treballador</button>}
    </form>
  );
}

function MiniHorari({ h }) {
  if (!h || !Object.keys(h).length) return <span className="muted xs">-</span>;
  return (
    <span className="mini-h" title="Dimarts a dissabte: a dalt migdia, a baix vespre">
      {DIES_FITXA.map(([d]) => {
        const x = h[d] || {};
        return (
          <i key={d}>
            <b className={`${x.m ? 'on' : ''} ${x.m ? localCls(x.m) : ''}`} />
            <b className={`${x.v ? (x.vr ? 'rot' : 'on') : ''} ${x.v ? localCls(x.v) : ''}`} />
          </i>
        );
      })}
    </span>
  );
}

export default function AdminWorkers({ workers, setWorkers, config, reloadAll }) {
  const toast = useToast();
  const [q, setQ] = useState('');
  const [view, setView] = useState('tots');
  const [modal, setModal] = useState(null);
  const [imp, setImp] = useState(false);

  const dup = useMemo(() => {
    const c = {};
    workers.forEach((w) => { const k = fullName(w).toLowerCase(); c[k] = (c[k] || 0) + 1; });
    return c;
  }, [workers]);
  const nq = q.trim().toLowerCase();
  const list = sortWorkers(workers).filter((w) =>
    (view === 'inactius' ? w.actiu === false : w.actiu !== false && (view === 'tots' || (view === 'cap' ? !w.tipus : w.tipus === view))) &&
    (!nq || `${fullName(w)} ${w.sobrenom || ''} ${w.usuari} ${(w.locals || []).join(' ')} ${(w.arees || []).join(' ')}`.toLowerCase().includes(nq)));
  const count = (t) => workers.filter((w) => w.actiu !== false && w.tipus === t).length;
  const noTipus = workers.filter((w) => w.actiu !== false && !w.tipus).length;

  async function save(p) {
    const w = await call('a_worker_save', p);
    setWorkers((all) => (p.id ? all.map((x) => (x.id === w.id ? w : x)) : [...all, w]));
    toast(p.id ? 'Fitxa guardada' : 'Treballador afegit');
    setModal(null);
  }
  async function del() {
    const w = modal.initial;
    if (!window.confirm(`Eliminar ${fullName(w)}? Només es pot eliminar si no té hores registrades.`)) return;
    try {
      await call('a_worker_delete', { id: w.id });
      setWorkers((all) => all.filter((x) => x.id !== w.id));
      toast('Treballador eliminat');
      setModal(null);
    } catch (e) {
      toast(e.message, 'err');
    }
  }
  const opts = [['tots', 'Tots'], ['fix', `Fixos (${count('fix')})`], ['extra_fix', `Extres fixos (${count('extra_fix')})`], ['extra', `Extres (${count('extra')})`]];
  if (noTipus) opts.push(['cap', `Sense tipus (${noTipus})`]);
  opts.push(['inactius', 'Inactius']);

  return (
    <>
      <div className="page-title">
        <h2>Treballadors</h2>
        <div className="toolbar">
          <button className="btn sm ghost" onClick={() => setImp(true)}>Importar fitxes</button>
          <button className="btn sm ghost" onClick={() => toast(`Descarregat: ${downloadFitxes(workers)}`)}>Descarregar fitxes (Excel)</button>
          <button className="btn sm main" onClick={() => setModal({})}>+ Afegir treballador</button>
        </div>
      </div>
      <section className="card">
        <div className="toolbar">
          <Seg label="Veure" value={view} onChange={setView} options={opts} />
          <input type="text" className="grow" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Cercar per nom, local o àrea" aria-label="Cercar" />
        </div>
        {!list.length ? <Empty>No hi ha cap treballador amb aquest filtre.</Empty> : (
          <div className="tw">
            <table>
              <thead><tr><th>Treballador</th><th>Àrees</th><th>Locals</th><th>Horari fix</th><th>Usuari</th><th>Contrasenya</th><th>S'apunta a</th></tr></thead>
              <tbody>
                {list.map((w) => (
                  <tr key={w.id} className={`click ${w.actiu === false ? 'off' : ''}`} onClick={() => setModal({ initial: w })}>
                    <td><span className="wname">{fullName(w)}{w.sobrenom ? ` (${w.sobrenom})` : ''}<small>{w.tipus ? tipusLabel(w.tipus) : 'Sense tipus'}{w.baixa ? ', de baixa' : ''}{dup[fullName(w).toLowerCase()] > 1 ? ', nom repetit' : ''}{w.actiu === false ? ', inactiu' : ''}</small></span></td>
                    <td>{(w.arees || []).join(', ')}</td>
                    <td><span className="names">{(w.locals || []).map((l) => <span key={l} className={`loc ${localCls(l)}`}>{localCode(l)}</span>)}</span></td>
                    <td><MiniHorari h={w.horari} /></td>
                    <td>{w.usuari}</td>
                    <td>{w.contrasenya}</td>
                    <td><span className="names">{w.fa_restaurant && <span className="tag">Serveis</span>}{(w.fa_catering || (w.tipus && w.tipus !== 'fix')) && <span className="tag blue">Càterings</span>}</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <p className="muted sm">Toca una fila per obrir-ne la fitxa. A l'horari fix, cada dia (de dimarts a dissabte) té el migdia a dalt i el vespre a baix; ratllat vol dir nit rotativa.</p>
      </section>
      {modal && (
        <Modal title={modal.initial ? fullName(modal.initial) : 'Afegir treballador'} onClose={() => setModal(null)} wide>
          <WorkerForm initial={modal.initial} workers={workers} config={config} onSave={save} onDelete={del} onCancel={() => setModal(null)} />
        </Modal>
      )}
      {imp && <ImportFitxes workers={workers} config={config} onClose={() => setImp(false)} onDone={reloadAll} />}
    </>
  );
}
