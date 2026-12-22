import { useMemo, useState } from 'react';
import { call } from '../api.js';
import { ErrorBox, Field, Modal, Spinner, useLoad, useToast, WeekNav } from '../ui.jsx';
import CateringPeople from './CateringPeople.jsx';
import { addDays, AREES, cap, cmp, DOW_NOM, dayNum, displayNames, fitxaKey, fmtLong, localCls, localCode, mondayOf, monthShort, parse, sortWorkers, tipusLabel, TORN, weekLabel } from '../util.js';

const key = (o) => `${o.dia}|${o.torn}|${o.lloc}`;
const areaOf = (w) => (w?.arees || [])[0] || 'Altres';
const AREA_ORDER = [...AREES, 'Altres'];
export const MOTIUS = ['festa', 'vacances', 'permís', 'baixa'];

// Fixos que hi van pel seu horari (sense mirar si aquell dia falten)
function fixedOf(slot, workers) {
  if (slot.local_tancat) return [];
  const k = fitxaKey(slot.dia);
  if (!k) return [];
  const out = [];
  for (const w of workers) {
    if (w.actiu === false || w.baixa) continue;
    const h = (w.horari || {})[k];
    if (h && h[slot.torn] === slot.lloc) out.push({ id: w.id, w, rot: slot.torn === 'v' && !!h.vr });
  }
  return out;
}

// Qui hi va de debò: fixos menys els que no venen + gent confirmada o apuntada
function whoIn(slot, workers, apunts, absencies) {
  if (slot.local_tancat) return { list: [], fora: [] };
  const abs = absencies.filter((a) => key(a) === key(slot));
  const absOf = (id) => abs.find((a) => a.treballador === id);
  const here = apunts.filter((x) => key(x) === key(slot));
  const fixed = fixedOf(slot, workers);
  const rotDecided = fixed.some((f) => f.rot && absOf(f.id));
  const list = [];
  const fora = [];
  for (const f of fixed) {
    const a = absOf(f.id);
    if (a) { fora.push({ id: f.id, w: f.w, motiu: a.motiu }); continue; }
    const ap = here.find((x) => x.treballador === f.id);
    list.push({ id: f.id, w: f.w, kind: f.rot && !rotDecided ? 'rot' : 'fix', hores: ap?.hores || '' });
  }
  const wMap = new Map(workers.map((w) => [w.id, w]));
  for (const a of here) {
    if (list.some((o) => o.id === a.treballador) || fora.some((o) => o.id === a.treballador)) continue;
    list.push({ id: a.treballador, w: wMap.get(a.treballador), kind: a.confirmat ? 'ok' : 'pend', hores: a.hores || '', apunt: a });
  }
  return { list, fora };
}

function byArea(list) {
  const groups = new Map();
  for (const o of list) groups.set(areaOf(o.w), [...(groups.get(areaOf(o.w)) || []), o]);
  return [...groups].sort((a, b) => AREA_ORDER.indexOf(a[0]) - AREA_ORDER.indexOf(b[0]));
}

function People({ list, label }) {
  if (!list.length) return null;
  const rank = { fix: 0, rot: 1, ok: 2, pend: 3 };
  return (
    <span className="plines">
      {byArea(list).map(([area, ps]) => (
        <span className="pline" key={area}>
          <span className="pa">{area}</span>
          <span className="pn">
            {[...ps].sort((a, b) => rank[a.kind] - rank[b.kind] || cmp(label(a.id), label(b.id))).map((p) => (
              <span key={p.id} className={p.kind === 'ok' ? 'who ok' : p.kind === 'pend' ? 'who' : `pfix ${p.kind === 'rot' ? 'rot' : ''}`} title={p.kind === 'rot' ? 'Nit rotativa: un dels rotatius fa festa' : undefined}>
                {label(p.id)}{p.hores && <small className="ph"> {p.hores}</small>}
              </span>
            ))}
          </span>
        </span>
      ))}
    </span>
  );
}

// Nom a la llista: només el nom. Si dos es diuen igual, s'hi afegeix l'inicial del cognom (o les lletres que calguin)
const nrm = (x) => String(x || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
function shortLabels(workers) {
  const m = new Map();
  const byNom = new Map();
  for (const w of workers) byNom.set(nrm(w.nom), [...(byNom.get(nrm(w.nom)) || []), w]);
  for (const ws of byNom.values()) {
    if (ws.length === 1) { m.set(ws[0].id, ws[0].nom || '?'); continue; }
    for (const w of ws) {
      const cg = String(w.cognom1 || w.cognom2 || '');
      let label = w.nom;
      if (cg) {
        let n = 1;
        while (n < cg.length && ws.some((o) => o !== w && nrm(o.cognom1 || o.cognom2).startsWith(nrm(cg.slice(0, n))))) n++;
        label = `${w.nom} ${cg.slice(0, n)}.`;
      }
      m.set(w.id, label);
    }
  }
  return m;
}

const isWorkDay = (d) => { const w = parse(d).getDay(); return w !== 0 && w !== 1; };
const stepDay = (d, n) => { let x = addDays(d, n); while (!isWorkDay(x)) x = addDays(x, n); return x; };
const firstWorkDay = (d) => (isWorkDay(d) ? d : stepDay(d, 1));
const slotOf = (slots, dia, torn, lloc) => slots.get(key({ dia, torn, lloc })) || { dia, torn, lloc, obert: false };
const plural = (n, a, b) => `${n} ${n === 1 ? a : b}`;
function statusOf(s, here) {
  if (s.local_tancat) return 'Local tancat';
  if (!s.obert) return '';
  const c = here.filter((a) => a.confirmat).length;
  const p = here.length - c;
  if (!here.length) return 'Obert per a extres';
  return `Obert: ${[c ? plural(c, 'confirmat', 'confirmats') : '', p ? plural(p, 'pendent', 'pendents') : ''].filter(Boolean).join(', ')}`;
}

// Un sol dia: cada local amb migdia i vespre, i els càterings
function DayView({ dia, data, workers, locals, label, onOpen, onCat }) {
  const slots = new Map((data.serveis || []).map((s) => [key(s), s]));
  const apunts = data.apunts || [];
  const absencies = data.absencies || [];
  const cats = (data.caterings || []).filter((c) => c.dia === dia).sort((a, b) => cmp(a.hora || '', b.hora || ''));
  const confOf = (c) => (data.cat_confirmats || []).filter((d) => d.catering === c.id).map((d) => d.treballador);
  const wMap = new Map(workers.map((w) => [w.id, w]));
  return (
    <div className="dview">
      {cats.length > 0 && (
        <section className="dloc l-cat">
          <h3>Càterings</h3>
          <div className="dcats">
            {cats.map((c) => {
              const ids = confOf(c);
              return (
                <button key={c.id} className="dcat" onClick={() => onCat(c)}>
                  <span className="dth"><b>{c.client}</b><span className="n">{[c.hora, c.lloc].filter(Boolean).join(', ')}</span></span>
                  {ids.length ? <People list={ids.map((id) => ({ id, w: wMap.get(id), kind: 'ok' }))} label={label} /> : <span className="muted sm">Encara no hi ha ningú. Toca per afegir gent.</span>}
                </button>
              );
            })}
          </div>
        </section>
      )}
      {!isWorkDay(dia) && <p className="closed">Dilluns i diumenge els restaurants tanquen.</p>}
      {isWorkDay(dia) && locals.map((l) => (
        <section key={l} className={`dloc ${localCls(l)}`}>
          <h3>{l}</h3>
          <div className="dturns">
            {['m', 'v'].map((t) => {
              const s = slotOf(slots, dia, t, l);
              const here = apunts.filter((a) => key(a) === key(s));
              const { list, fora } = whoIn(s, workers, apunts, absencies);
              const st = statusOf(s, here);
              return (
                <button key={t} className={`dturn ${s.local_tancat ? 'shut' : s.obert ? 'open' : ''}`} onClick={() => onOpen(s)}>
                  <span className="dth"><b>{TORN[t]}</b>{list.length > 0 && <span className="n">{list.length} {list.length === 1 ? 'persona' : 'persones'}</span>}</span>
                  {st && <span className="cnt">{st}</span>}
                  {s.obert && s.nota && <span className="nt">Falta: {s.nota}</span>}
                  <People list={list} label={label} />
                  {!s.local_tancat && !list.length && <span className="muted sm">Ningú</span>}
                  {fora.length > 0 && <span className="fora">No hi van: {fora.map((f) => `${label(f.id)} (${f.motiu})`).join(', ')}</span>}
                </button>
              );
            })}
          </div>
        </section>
      ))}
    </div>
  );
}

function FixosSect({ slot, workers, absencies, names, busy, onSet }) {
  const fixos = fixedOf(slot, workers);
  if (!fixos.length) return null;
  const absOf = (id) => absencies.find((a) => key(a) === key(slot) && a.treballador === id);
  const venen = fixos.filter((o) => !absOf(o.id)).length;
  return (
    <div className="sect">
      <h3>Pel seu horari: {venen} de {fixos.length} hi van</h3>
      {fixos.map((o) => {
        const a = absOf(o.id);
        return (
          <div className="ch" key={o.id}>
            <span className={`wname ${a ? 'off' : ''}`}>{names.get(o.id)}<small>{a ? `No hi va: ${a.motiu}` : o.rot ? 'Nit rotativa' : 'Hi va'}</small></span>
            <select className="sm" value={a ? a.motiu : ''} disabled={busy} onChange={(e) => onSet(o.id, e.target.value)} aria-label={`${names.get(o.id)}: hi va o no`}>
              <option value="">Hi va</option>
              {[...MOTIUS, ...(a && !MOTIUS.includes(a.motiu) ? [a.motiu] : [])].map((m) => <option key={m} value={m}>No hi va: {m}</option>)}
            </select>
          </div>
        );
      })}
      <p className="muted xs">Si algú fix no ve aquest dia, tria el motiu: deixa de sortir aquí i al seu horari.</p>
    </div>
  );
}

function ServiceModal({ slot, apunts, absencies, workers, names, onClose, onChanged }) {
  const toast = useToast();
  const [nota, setNota] = useState(slot.nota || '');
  const [busy, setBusy] = useState(false);
  const [pick, setPick] = useState('');
  const here = apunts.filter((a) => key(a) === key(slot));
  const ids = new Set(here.map((a) => a.treballador));
  const conf = here.filter((a) => a.confirmat);
  const pend = here.filter((a) => !a.confirmat);
  const wMap = new Map(workers.map((w) => [w.id, w]));
  const candidates = sortWorkers(workers.filter((w) => w.actiu !== false && !ids.has(w.id)))
    .sort((a, b) => Number((b.locals || []).includes(slot.lloc)) - Number((a.locals || []).includes(slot.lloc)));

  async function run(fn, msg) {
    setBusy(true);
    try { await fn(); if (msg) toast(msg); await onChanged(); } catch (e) { toast(e.message, 'err'); }
    setBusy(false);
  }
  const setOpen = (obert) => run(() => call('a_servei_set', { dia: slot.dia, torn: slot.torn, lloc: slot.lloc, obert, nota }), obert ? 'Servei obert' : 'Servei tancat');
  const setShut = (on) => run(() => call('a_servei_set', { dia: slot.dia, torn: slot.torn, lloc: slot.lloc, obert: false, local_tancat: on, nota: '' }), on ? 'Marcat: el local tanca' : 'El local obre');
  const saveNota = () => run(() => call('a_servei_set', { dia: slot.dia, torn: slot.torn, lloc: slot.lloc, obert: true, nota }), 'Nota guardada');
  const setAbs = (treballador, motiu) => run(() => call('a_absencia_set', { treballador, dia: slot.dia, torn: slot.torn, lloc: slot.lloc, on: !!motiu, motiu }), motiu ? 'Marcat: no hi va' : 'Marcat: hi va');
  const fixSect = <FixosSect slot={slot} workers={workers} absencies={absencies} names={names} busy={busy} onSet={setAbs} />;
  const setEstat = (treballador, estat, msg) => run(() => call('a_apunt_set', { treballador, dia: slot.dia, torn: slot.torn, lloc: slot.lloc, estat }), msg);
  const person = (a) => {
    const w = wMap.get(a.treballador);
    return <span className="wname">{names.get(a.treballador) || '(eliminat)'}{a.hores ? ` (${a.hores})` : ''}<small>{w ? tipusLabel(w.tipus) : ''}{a.afegit_per === 'admin' ? ', afegit per administració' : ''}</small></span>;
  };

  return (
    <Modal title={`${cap(fmtLong(slot.dia))}, ${TORN[slot.torn].toLowerCase()}`} onClose={onClose} wide>
      <div className="ch"><span className={`loc ${localCls(slot.lloc)}`}>{slot.lloc}</span>{slot.local_tancat ? <span className="pill red">El local tanca</span> : slot.obert ? <span className="pill ok">Obert: la gent s'hi pot apuntar</span> : <span className="pill gray">No cal gent</span>}</div>
      {slot.local_tancat ? (
        <>
          <p className="muted">El local tanca aquest torn (per exemple, un festiu). Els fixos no el veuen al seu horari i els extres no s'hi poden apuntar.</p>
          <div className="actions">
            <button className="btn" onClick={onClose}>Tancar</button>
            <button className="btn main" disabled={busy} onClick={() => setShut(false)}>El local obre</button>
          </div>
        </>
      ) : slot.obert ? (
        <>
          <Field label="Què falta (ho veuen els treballadors)">
            <div style={{ display: 'flex', gap: 8 }}>
              <input type="text" value={nota} maxLength={120} placeholder="Ex.: 1 sala, 1 cuina" onChange={(e) => setNota(e.target.value)} />
              <button className="btn sm" disabled={busy || nota === (slot.nota || '')} onClick={saveNota}>Guardar</button>
            </div>
          </Field>
          {fixSect}
          <div className="sect">
            <h3>Confirmats ({conf.length})</h3>
            {!conf.length && <p className="muted sm">Encara no hi ha ningú confirmat.</p>}
            {conf.map((a) => (
              <div className="ch" key={a.id}>{person(a)}<button className="btn xs ghost" disabled={busy} onClick={() => setEstat(a.treballador, 'pendent', 'Confirmació treta')}>Treure la confirmació</button></div>
            ))}
          </div>
          <div className="sect">
            <h3>S'hi han apuntat ({pend.length})</h3>
            {!pend.length && <p className="muted sm">Ningú pendent.</p>}
            {pend.map((a) => (
              <div className="ch" key={a.id}>{person(a)}
                <span style={{ display: 'flex', gap: 6 }}>
                  <button className="btn xs main" disabled={busy} onClick={() => setEstat(a.treballador, 'confirmat', 'Confirmat')}>Confirmar</button>
                  <button className="btn xs ghost" disabled={busy} onClick={() => setEstat(a.treballador, 'cap', 'Tret del servei')}>Treure</button>
                </span>
              </div>
            ))}
          </div>
          <div className="sect">
            <h3>Afegir algú directament</h3>
            <div style={{ display: 'flex', gap: 8 }}>
              <select value={pick} onChange={(e) => setPick(e.target.value)} aria-label="Treballador">
                <option value="">Tria un treballador</option>
                {candidates.map((w) => <option key={w.id} value={w.id}>{names.get(w.id)}{(w.locals || []).includes(slot.lloc) ? ` (${localCode(slot.lloc)})` : ''}</option>)}
              </select>
              <button className="btn sm main" disabled={busy || !pick} onClick={() => { setEstat(pick, 'confirmat', 'Afegit i confirmat'); setPick(''); }}>Afegir i confirmar</button>
            </div>
          </div>
          <div className="sect">
            <div style={{ display: 'flex', gap: 18, flexWrap: 'wrap' }}>
              <button className="link danger" disabled={busy} onClick={() => setOpen(false)}>Ja no cal gent</button>
              <button className="link danger" disabled={busy} onClick={() => setShut(true)}>El local tanca aquest torn</button>
            </div>
            <p className="muted xs">"Ja no cal gent" l'amaga als extres i esborra els apuntats pendents. "El local tanca" també treu aquest torn de l'horari dels fixos.</p>
          </div>
        </>
      ) : (
        <>
          {fixSect}
          {conf.length > 0 && <p><strong>També hi van:</strong> {conf.map((a) => `${names.get(a.treballador)}${a.hores ? ` (${a.hores})` : ''}`).join(', ')}</p>}
          <p className="muted">Si l'obres, els extres el veuran i s'hi podran apuntar.</p>
          <Field label="Què falta (opcional)"><input type="text" value={nota} maxLength={120} placeholder="Ex.: 1 sala" onChange={(e) => setNota(e.target.value)} /></Field>
          <div className="actions">
            <button className="btn" onClick={onClose}>Cancel·lar</button>
            <button className="btn main" disabled={busy} onClick={() => setOpen(true)}>Obrir el servei</button>
          </div>
          <button className="link danger" style={{ justifySelf: 'start' }} disabled={busy} onClick={() => setShut(true)}>El local tanca aquest torn (festiu)</button>
        </>
      )}
    </Modal>
  );
}

export default function AdminServeis({ workers, config, today }) {
  const cur = mondayOf(today);
  const [view, setViewRaw] = useState(() => {
    try { const v = localStorage.getItem('gh_vista_serveis'); if (v === 'dia' || v === 'setmana') return v; } catch { /* sense memòria */ }
    return typeof window !== 'undefined' && window.innerWidth < 700 ? 'dia' : 'setmana';
  });
  const setView = (v) => { setViewRaw(v); try { localStorage.setItem('gh_vista_serveis', v); } catch { /* sense memòria */ } };
  const [week, setWeek] = useState(cur);
  const [dia, setDia] = useState(() => firstWorkDay(today));
  const [sel, setSel] = useState(null);
  const names = useMemo(() => displayNames(workers), [workers]);
  const from = addDays(week, 1);
  const to = addDays(week, 5);
  const isDay = view === 'dia';
  const { data, loading, error, reload } = useLoad(() => call('a_serveis', isDay ? { from: dia, to: dia } : { from: week, to: addDays(week, 6) }), [view, isDay ? dia : week]);
  const [selCat, setSelCat] = useState(null);
  const cats = [...(data?.caterings || [])].sort((a, b) => cmp(a.dia, b.dia) || cmp(a.hora || '', b.hora || ''));
  const catsOf = (d) => cats.filter((c) => c.dia === d);
  const confOf = (c) => (data?.cat_disp || []).filter((d) => d.catering === c.id && d.confirmat).map((d) => d.treballador);
  const wById = useMemo(() => new Map(workers.map((w) => [w.id, w])), [workers]);
  const CatBtn = ({ c, cls = 'catb' }) => {
    const ids = confOf(c);
    return (
      <button className={cls} onClick={() => setSelCat(c)}>
        <span className="sr1"><b>{c.client}</b>{c.hora ? ` ${c.hora}` : ''}</span>
        <span className="sr2">{ids.length ? `${ids.length} ${ids.length === 1 ? 'hi va' : 'hi van'}` : 'Ningú encara'}{c.lloc ? `, ${c.lloc}` : ''}</span>
        <People list={ids.map((id) => ({ id, w: wById.get(id), kind: 'ok' }))} label={short} />
      </button>
    );
  };
  const extraDays = cats.filter((c) => !isWorkDay(c.dia)).map((c) => c.dia);
  const days = Array.from({ length: 5 }, (_, i) => addDays(from, i));
  const locals = config.restaurants || [];
  const slots = new Map((data?.serveis || []).map((s) => [key(s), s]));
  const apunts = data?.apunts || [];
  const absencies = data?.absencies || [];
  const pend = apunts.filter((a) => !a.confirmat && slots.get(key(a))?.obert).length;
  const open = (data?.serveis || []).filter((s) => s.obert).length;
  const labels = useMemo(() => shortLabels(workers), [workers]);
  const short = (id) => labels.get(id) || '?';
  const goDay = (d) => { setDia(d); setView('dia'); };
  const goWeekView = () => { setWeek(mondayOf(dia)); setView('setmana'); };
  const goDayView = () => { setDia(week === cur ? firstWorkDay(today) : addDays(week, 1)); setView('dia'); };
  const daySub = dia === today ? 'Avui' : dia === stepDay(today, 1) && isWorkDay(today) ? 'Proper dia obert' : undefined;

  return (
    <>
      <div className="page-title">
        <h2>Serveis i qui hi va</h2>
        <span className="muted sm">Toca un servei per obrir-lo als extres, posar què falta, confirmar gent o marcar qui no ve.</span>
      </div>
      <div className="svtool">
        <div className="seg" role="group" aria-label="Com ho vols veure">
          <button className={isDay ? 'on' : ''} onClick={() => !isDay && goDayView()}>Un dia</button>
          <button className={!isDay ? 'on' : ''} onClick={() => isDay && goWeekView()}>Setmana</button>
        </div>
        <label className="godate">
          <span>Anar al dia</span>
          <input type="date" value={isDay ? dia : addDays(week, 1)} onChange={(e) => e.target.value && goDay(e.target.value)} />
        </label>
        {isDay && dia !== firstWorkDay(today) && <button className="link" onClick={() => setDia(firstWorkDay(today))}>Tornar a avui</button>}
      </div>
      {isDay ? (
        <WeekNav label={cap(fmtLong(dia))} sub={daySub} onPrev={() => setDia(stepDay(dia, -1))} onNext={() => setDia(stepDay(dia, 1))} />
      ) : (
        <WeekNav label={weekLabel(week)} sub={week === cur ? 'Aquesta setmana' : undefined} onPrev={() => setWeek(addDays(week, -7))} onNext={() => setWeek(addDays(week, 7))} />
      )}
      {data && !isDay && (
        <div className="stats">
          <div className="stat"><div className="k">Serveis oberts</div><div className="v">{open}</div></div>
          <div className="stat"><div className="k">Pendents de confirmar</div><div className="v">{pend}</div></div>
          <div className="stat"><div className="k">Confirmats</div><div className="v">{apunts.filter((a) => a.confirmat).length}</div></div>
        </div>
      )}
      {loading && <Spinner />}
      {error && <ErrorBox msg={error} onRetry={reload} />}
      {data && isDay && <DayView dia={dia} data={data} workers={workers} locals={locals} label={short} onOpen={setSel} onCat={setSelCat} />}
      {data && !isDay && (
        <div className="slist">
          {[...new Set([...days, ...extraDays])].sort().map((d) => {
            if (!isWorkDay(d)) {
              return (
                <section key={d} className="daygroup">
                  <h3>{cap(fmtLong(d))}</h3>
                  {catsOf(d).map((c) => <CatBtn key={c.id} c={c} cls="srow l-cat" />)}
                </section>
              );
            }
            const all = locals.flatMap((l) => ['m', 'v'].map((t) => slotOf(slots, d, t, l)));
            const shown = all.filter((s) => s.obert || s.local_tancat || whoIn(s, workers, apunts, absencies).list.length);
            const closed = all.filter((s) => !shown.includes(s));
            return (
              <section key={d} className="daygroup">
                <h3><button className="link" onClick={() => goDay(d)}>{cap(fmtLong(d))}</button></h3>
                {catsOf(d).map((c) => <CatBtn key={c.id} c={c} cls="srow l-cat" />)}
                {shown.map((s) => {
                  const here = apunts.filter((a) => key(a) === key(s));
                  const { list } = whoIn(s, workers, apunts, absencies);
                  return (
                    <button key={key(s)} className={`srow ${s.local_tancat ? 'shut' : s.obert ? 'open' : 'fixed'} ${localCls(s.lloc)}`} onClick={() => setSel(s)}>
                      <span className="sr1"><b>{s.lloc}</b> {TORN[s.torn].toLowerCase()}</span>
                      <span className="sr2">
                        {statusOf(s, here) || (here.length ? `${plural(here.length, 'confirmat', 'confirmats')}, no obert per a extres` : 'No està obert per a extres')}
                        {s.obert && s.nota ? `. Falta: ${s.nota}` : ''}
                      </span>
                      <People list={list} label={short} />
                    </button>
                  );
                })}
                {!shown.length && !catsOf(d).length && <p className="muted sm">Cap servei obert.</p>}
                <div className="chips">
                  {closed.map((s) => <button key={key(s)} className="chip" onClick={() => setSel(s)}>+ {localCode(s.lloc)} {TORN[s.torn].toLowerCase()}</button>)}
                </div>
              </section>
            );
          })}
        </div>
      )}
      {data && !isDay && (
        <div className="sgrid-wrap" style={{ overflowX: 'auto' }}>
          {extraDays.length > 0 && (
            <div className="catextra l-cat">
              <span className="muted sm">Càterings en dilluns o diumenge aquesta setmana:</span>
              {cats.filter((c) => !isWorkDay(c.dia)).map((c) => (
                <div key={c.id} className="catextra-i"><span className="muted xs">{cap(fmtLong(c.dia))}</span><CatBtn c={c} /></div>
              ))}
            </div>
          )}

          <div className="sgrid" role="grid">
            <div />
            {days.map((d) => (
              <button key={d} className={`h hbtn ${d === today ? 'today' : ''}`} onClick={() => goDay(d)} title="Veure només aquest dia">{DOW_NOM[(parse(d).getDay() + 6) % 7]}<small>{dayNum(d)} {monthShort(d)}</small></button>
            ))}
            {cats.some((c) => isWorkDay(c.dia)) && (
              <>
            <div className="rl l-cat"><b>Càterings</b><span>{cats.filter((c) => isWorkDay(c.dia)).length} aquesta setmana</span></div>
              {days.map((d) => (
                <div key={d} className="catcell l-cat">
                  {catsOf(d).map((c) => <CatBtn key={c.id} c={c} />)}
                </div>
              ))}
              </>
            )}
            {locals.map((l) => ['m', 'v'].map((t) => (
              <div key={l + t} style={{ display: 'contents' }}>
                <div className={`rl ${localCls(l)}`}><b>{l}</b><span>{TORN[t]}</span></div>
                {days.map((d) => {
                  const s = slotOf(slots, d, t, l);
                  const here = apunts.filter((a) => key(a) === key(s));
                  const { list, fora } = whoIn(s, workers, apunts, absencies);
                  return (
                    <button key={d} className={`slot ${s.local_tancat ? 'shut' : s.obert ? 'open' : list.length ? 'closed has' : 'closed'} ${localCls(l)}`} onClick={() => setSel(s)} aria-label={`${l}, ${TORN[t]}, ${fmtLong(d)}${s.obert ? ', obert' : ''}`}>
                      {s.local_tancat ? (
                        <span className="cnt">Local tancat</span>
                      ) : (
                        <>
                          {s.obert && <span className="cnt">{statusOf(s, here)}</span>}
                          {s.obert && s.nota && <span className="nt">Falta: {s.nota}</span>}
                          <People list={list} label={short} />
                          {fora.length > 0 && <span className="fora">No hi {fora.length === 1 ? 'va' : 'van'}: {fora.map((f) => short(f.id)).join(', ')}</span>}
                          {!s.obert && <span className="plus">+ Obrir per a extres</span>}
                        </>
                      )}
                    </button>
                  );
                })}
              </div>
            )))}
          </div>
        </div>
      )}
      <div className="legend">
        <span><span className="pfix">Nom</span> fix, pel seu horari</span>
        <span><span className="pfix rot">Nom</span> nit rotativa (un fa festa)</span>
        <span><span className="who ok">Nom</span> confirmat (extra o canvi)</span>
        <span><span className="who">Nom</span> apuntat, pendent</span>
        <span><span className="who" style={{ background: 'repeating-linear-gradient(135deg,#e2e4de 0 4px,#f1f2ee 4px 8px)' }}>Local tancat</span> festiu o tancat</span>
        {!isDay && <span>Toca el nom d'un dia per veure'l sol.</span>}
      </div>
      {selCat && (
        <Modal title={selCat.client} onClose={() => setSelCat(null)}>
          <p className="muted sm" style={{ marginTop: -6 }}>{[cap(fmtLong(selCat.dia)), selCat.hora && `a les ${selCat.hora}`, selCat.lloc].filter(Boolean).join(', ')}</p>
          <CateringPeople catering={selCat} disp={data?.cat_disp || []} workers={workers} names={names} onChanged={reload} />
        </Modal>
      )}
      {sel && (
        <ServiceModal
          key={key(sel)}
          slot={slots.get(key(sel)) || sel}
          apunts={apunts}
          absencies={absencies}
          workers={workers}
          names={names}
          onClose={() => setSel(null)}
          onChanged={reload}
        />
      )}
    </>
  );
}
