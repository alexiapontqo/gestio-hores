import { useState } from 'react';
import { call } from '../api.js';
import { Empty, ErrorBox, Seg, Spinner, useLoad, useToast } from '../ui.jsx';
import { ICheck } from '../icons.jsx';
import { cap, cmp, fmtLong, localCls, todayISO, TORN } from '../util.js';

const MESOS = ['gener', 'febrer', 'març', 'abril', 'maig', 'juny', 'juliol', 'agost', 'setembre', 'octubre', 'novembre', 'desembre'];
const deMes = (m) => (/^[aeiou]/.test(m) ? `d'${m}` : `de ${m}`);

const k = (s) => `${s.dia}|${s.torn}|${s.lloc}`;

export default function Serveis({ worker }) {
  const toast = useToast();
  const mineLocals = (worker.locals || []).filter(Boolean);
  const [filter, setFilter] = useState(mineLocals.length ? 'meus' : 'tots');
  const { data, loading, error, reload, setData } = useLoad(() => call('w_serveis'), []);
  const [busy, setBusy] = useState(null);

  async function toggle(s, on) {
    setBusy(k(s));
    try {
      await call('w_apunt_set', { dia: s.dia, torn: s.torn, lloc: s.lloc, on });
      setData((d) => ({ ...d, mine: on ? [...d.mine, { ...s, confirmat: false }] : d.mine.filter((m) => k(m) !== k(s)) }));
      toast(on ? 'T\'hi has apuntat. Et confirmaran si cal.' : 'T\'has tret d\'aquest servei');
    } catch (e) {
      toast(e.message, 'err');
      reload();
    }
    setBusy(null);
  }

  const mine = new Map((data?.mine || []).map((m) => [k(m), m]));
  let list = (data?.serveis || []).filter((s) => filter === 'tots' || mineLocals.includes(s.lloc) || mine.has(k(s)));
  list = list.sort((a, b) => cmp(a.dia, b.dia) || cmp(a.torn, b.torn) || cmp(a.lloc, b.lloc));
  const byDay = new Map();
  list.forEach((s) => byDay.set(s.dia, [...(byDay.get(s.dia) || []), s]));

  return (
    <>
      <div className="page-title"><h2>Serveis on falta gent</h2></div>
      <p className="lead">Apunta't als serveis que puguis fer. Quan et confirmin, et sortirà al teu horari.</p>
      {Number(todayISO().slice(8, 10)) >= 20 && (
        <p className="reminder">Ja et pots apuntar als serveis {deMes(MESOS[Number(todayISO().slice(5, 7)) % 12])}. Fes-ho abans que acabi aquest mes.</p>
      )}
      {mineLocals.length > 0 && (
        <div className="filterbar">
          <Seg label="Quins serveis" value={filter} onChange={setFilter} options={[['meus', mineLocals.length === 1 ? `Només ${mineLocals[0]}` : 'Els meus locals'], ['tots', 'Tots els locals']]} />
        </div>
      )}
      {loading && <Spinner />}
      {error && <ErrorBox msg={error} onRetry={reload} />}
      {data && !list.length && <Empty>Ara mateix no hi ha cap servei obert{filter === 'meus' ? ' als teus locals' : ''}.</Empty>}
      {[...byDay].map(([dia, ss]) => (
        <section className="daygroup" key={dia}>
          <h3>{cap(fmtLong(dia))}</h3>
          {ss.map((s) => {
            const m = mine.get(k(s));
            const st = m ? (m.confirmat ? 'ok' : 'mine') : '';
            return (
              <div key={k(s)} className={`ticket ${localCls(s.lloc)} ${st}`}>
                <div className="tb">
                  <span className="tt">{TORN[s.torn]}</span>
                  <span className="ts">{s.lloc}</span>
                  {s.nota && <span className="tn">Falta: {s.nota}</span>}
                </div>
                <div className="stub">
                  {!m && <button className="btn main sm" disabled={busy === k(s)} onClick={() => toggle(s, true)}>M'hi apunto</button>}
                  {m && !m.confirmat && (
                    <>
                      <span className="stamp">Apuntat<small>Pendent de confirmar</small></span>
                      <button className="link xs" disabled={busy === k(s)} onClick={() => toggle(s, false)}>Treure'm</button>
                    </>
                  )}
                  {m?.confirmat && <span className="stamp"><ICheck />Confirmat<small>Hi has d'anar</small></span>}
                </div>
              </div>
            );
          })}
        </section>
      ))}
      {data && <p className="muted sm">Si al final no hi pots anar: si encara no t'han confirmat, treu-te tu mateix aquí. Si ja estàs confirmat, avisa per WhatsApp.</p>}
    </>
  );
}
