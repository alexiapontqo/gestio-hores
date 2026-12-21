import { useMemo, useState } from 'react';
import { call } from '../api.js';
import { ErrorBox, Field, Modal, Spinner, useLoad, useToast, WeekNav } from '../ui.jsx';
import { addDays, cap, cmp, DOW_NOM, dayNum, displayNames, fmtLong, localCls, localCode, mondayOf, monthShort, sortWorkers, tipusLabel, TORN, weekLabel } from '../util.js';

const key = (o) => `${o.dia}|${o.torn}|${o.lloc}`;

function ServiceModal({ slot, apunts, workers, names, onClose, onChanged }) {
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
  const setEstat = (treballador, estat, msg) => run(() => call('a_apunt_set', { treballador, dia: slot.dia, torn: slot.torn, lloc: slot.lloc, estat }), msg);
  const person = (a) => {
    const w = wMap.get(a.treballador);
    return <span className="wname">{names.get(a.treballador) || '(eliminat)'}<small>{w ? tipusLabel(w.tipus) : ''}{a.afegit_per === 'admin' ? ', afegit per administració' : ''}</small></span>;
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
  const [week, setWeek] = useState(cur);
  const [sel, setSel] = useState(null);
  const names = useMemo(() => displayNames(workers), [workers]);
  const from = addDays(week, 1);
  const to = addDays(week, 5);
  const { data, loading, error, reload } = useLoad(() => call('a_serveis', { from, to }), [week]);
  const days = Array.from({ length: 5 }, (_, i) => addDays(from, i));
  const locals = config.restaurants || [];
  const slots = new Map((data?.serveis || []).map((s) => [key(s), s]));
  const apunts = data?.apunts || [];
  const pend = apunts.filter((a) => !a.confirmat && slots.get(key(a))?.obert).length;
  const open = (data?.serveis || []).filter((s) => s.obert).length;
  const short = (id) => (names.get(id) || '?').split(' ')[0];

  return (
    <>
      <div className="page-title">
        <h2>Serveis on falta gent</h2>
        <span className="muted sm">Toca una casella per obrir-la, posar què falta o confirmar gent.</span>
      </div>
      <WeekNav label={weekLabel(week)} sub={week === cur ? 'Aquesta setmana' : undefined} onPrev={() => setWeek(addDays(week, -7))} onNext={() => setWeek(addDays(week, 7))} />
      {data && (
        <div className="stats">
          <div className="stat"><div className="k">Serveis oberts</div><div className="v">{open}</div></div>
          <div className="stat"><div className="k">Pendents de confirmar</div><div className="v">{pend}</div></div>
          <div className="stat"><div className="k">Confirmats</div><div className="v">{apunts.filter((a) => a.confirmat).length}</div></div>
        </div>
      )}
      {loading && <Spinner />}
      {error && <ErrorBox msg={error} onRetry={reload} />}
      {data && (
        <div className="slist">
          {days.map((d) => {
            const all = locals.flatMap((l) => ['m', 'v'].map((t) => slots.get(key({ dia: d, torn: t, lloc: l })) || { dia: d, torn: t, lloc: l, obert: false }));
            const shown = all.filter((s) => s.obert || s.local_tancat);
            const closed = all.filter((s) => !s.obert && !s.local_tancat);
            return (
              <section key={d} className="daygroup">
                <h3>{cap(fmtLong(d))}</h3>
                {shown.map((s) => {
                  const here = apunts.filter((a) => key(a) === key(s));
                  return (
                    <button key={key(s)} className={`srow ${s.local_tancat ? 'shut' : 'open'} ${localCls(s.lloc)}`} onClick={() => setSel(s)}>
                      <span className="sr1"><b>{s.lloc}</b> {TORN[s.torn].toLowerCase()}</span>
                      <span className="sr2">
                        {s.local_tancat ? 'Local tancat' : here.length ? `${here.filter((a) => a.confirmat).length} confirmats, ${here.filter((a) => !a.confirmat).length} pendents` : 'Obert, ningú encara'}
                        {s.obert && s.nota ? `. Falta: ${s.nota}` : ''}
                      </span>
                      {s.obert && here.length > 0 && <span className="ppl">{here.map((a) => <span key={a.id} className={`who ${a.confirmat ? 'ok' : ''}`}>{short(a.treballador)}</span>)}</span>}
                    </button>
                  );
                })}
                {!shown.length && <p className="muted sm">Cap servei obert.</p>}
                <div className="chips">
                  {closed.map((s) => <button key={key(s)} className="chip" onClick={() => setSel(s)}>+ {localCode(s.lloc)} {TORN[s.torn].toLowerCase()}</button>)}
                </div>
              </section>
            );
          })}
        </div>
      )}
      {data && (
        <div className="sgrid-wrap" style={{ overflowX: 'auto' }}>
          <div className="sgrid" role="grid">
            <div />
            {days.map((d) => (
              <div key={d} className={`h ${d === today ? 'today' : ''}`}>{DOW_NOM[(new Date(d + 'T12:00:00').getDay() + 6) % 7]}<small>{dayNum(d)} {monthShort(d)}</small></div>
            ))}
            {locals.map((l) => ['m', 'v'].map((t) => (
              <div key={l + t} style={{ display: 'contents' }}>
                <div className={`rl ${localCls(l)}`}><b>{l}</b><span>{TORN[t]}</span></div>
                {days.map((d) => {
                  const s = slots.get(key({ dia: d, torn: t, lloc: l })) || { dia: d, torn: t, lloc: l, obert: false };
                  const here = apunts.filter((a) => key(a) === key(s)).sort((a, b) => Number(b.confirmat) - Number(a.confirmat) || cmp(short(a.treballador), short(b.treballador)));
                  return (
                    <button key={d} className={`slot ${s.local_tancat ? 'shut' : s.obert ? 'open' : 'closed'} ${localCls(l)}`} onClick={() => setSel(s)} aria-label={`${l}, ${TORN[t]}, ${fmtLong(d)}${s.obert ? ', obert' : ', tancat'}`}>
                      {s.obert ? (
                        <>
                          <span className="cnt">{here.length ? `${here.filter((a) => a.confirmat).length} confirmats, ${here.filter((a) => !a.confirmat).length} pendents` : 'Obert, ningú encara'}</span>
                          {s.nota && <span className="nt">Falta: {s.nota}</span>}
                          <span className="ppl">{here.map((a) => <span key={a.id} className={`who ${a.confirmat ? 'ok' : ''}`}>{short(a.treballador)}</span>)}</span>
                        </>
                      ) : s.local_tancat ? (
                        <span className="cnt">Local tancat</span>
                      ) : (
                        <span className="plus">+ Obrir</span>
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
        <span><span className="who ok">Nom</span> confirmat</span>
        <span><span className="who">Nom</span> apuntat, pendent</span>
        <span><span className="who" style={{ background: 'repeating-linear-gradient(135deg,#e2e4de 0 4px,#f1f2ee 4px 8px)' }}>Local tancat</span> festiu o tancat</span>
        <span>Per defecte s'obren divendres i dissabte (a Tacollona només vespres). Ho pots canviar a Configuració.</span>
      </div>
      {sel && (
        <ServiceModal
          key={key(sel)}
          slot={slots.get(key(sel)) || sel}
          apunts={apunts}
          workers={workers}
          names={names}
          onClose={() => setSel(null)}
          onChanged={reload}
        />
      )}
    </>
  );
}
