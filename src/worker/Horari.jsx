import { useState } from 'react';
import { call } from '../api.js';
import { ErrorBox, Spinner, useLoad, WeekNav } from '../ui.jsx';
import { addDays, cap, cmp, dayNum, dayShort, fitxaKey, localCls, mondayOf, TORN, weekLabel } from '../util.js';

function Loc({ l }) {
  return <span className={`loc ${localCls(l)}`}>{l}</span>;
}

export default function Horari({ worker, today, onGo, canServeis, canCat, load }) {
  const cur = mondayOf(today);
  const [week, setWeek] = useState(cur);
  const end = addDays(week, 6);
  const { data, loading, error, reload } = useLoad(() => (load ? load(week, end) : call('w_horari', { from: week, to: end })), [week, worker.id]);
  const fix = !worker.baixa && (worker.tipus === 'fix' || Object.keys(worker.horari || {}).length > 0);
  const days = Array.from({ length: 7 }, (_, i) => addDays(week, i));

  const itemsOf = (d) => {
    const out = [];
    const k = fitxaKey(d);
    const h = k && (data?.horari || {})[k];
    const closed = (torn, lloc) => (data?.tancats || []).some((t) => t.dia === d && t.torn === torn && t.lloc === lloc);
    const absent = (torn, lloc) => (data?.absencies || []).find((a) => a.dia === d && a.torn === torn && a.lloc === lloc);
    const extres = (data?.serveis || []).filter((x) => x.dia === d);
    const fixKind = (torn, lloc) => (closed(torn, lloc) ? 'tancat' : absent(torn, lloc) ? 'fora' : 'fix');
    const rotDecided = h?.vr && (absent('v', h.v) || extres.some((x) => x.torn === 'v' && x.lloc === h.v));
    if (h?.m) out.push({ key: 'fm', torn: 'm', lloc: h.m, kind: fixKind('m', h.m), motiu: absent('m', h.m)?.motiu });
    if (h?.v) out.push({ key: 'fv', torn: 'v', lloc: h.v, kind: fixKind('v', h.v), motiu: absent('v', h.v)?.motiu, rot: !!h.vr && !rotDecided });
    for (const s of extres) {
      const f = out.find((x) => x.torn === s.torn && x.lloc === s.lloc && x.kind === 'fix');
      if (f) { f.hores = s.hores || ''; continue; }
      out.push({ key: s.id, torn: s.torn, lloc: s.lloc, kind: 'extra', hores: s.hores || '' });
    }
    out.sort((a, b) => cmp(a.torn, b.torn));
    const cats = (data?.caterings || []).filter((c) => c.dia === d);
    return { out, cats };
  };
  const visible = days.filter((d) => {
    const w = (new Date(d + 'T12:00:00').getDay());
    if (w !== 0 && w !== 1) return true;
    const { out, cats } = itemsOf(d);
    return out.length || cats.length;
  });
  const working = (out) => out.filter((x) => x.kind === 'fix' || x.kind === 'extra');
  const closedNotes = (out) => {
    const by = {};
    out.filter((x) => x.kind === 'tancat').forEach((x) => { by[x.lloc] = [...(by[x.lloc] || []), x.torn]; });
    return Object.entries(by).map(([l, ts]) => `${l} tanca ${ts.length > 1 ? 'tot el dia' : ts[0] === 'm' ? 'a migdia' : 'al vespre'}`);
  };
  const anyRot = Object.values(data?.horari || {}).some((x) => x.vr);
  const nothing = data && visible.every((d) => { const { out, cats } = itemsOf(d); return !out.length && !cats.length; });

  return (
    <>
      <div className="page-title"><h2>El meu horari</h2></div>
      <WeekNav
        label={weekLabel(week)}
        sub={week === cur ? 'Aquesta setmana' : week === addDays(cur, 7) ? 'La setmana que ve' : undefined}
        onPrev={() => setWeek(addDays(week, -7))}
        onNext={() => setWeek(addDays(week, 7))}
        prevOff={week <= addDays(cur, -7)}
        nextOff={week >= addDays(cur, 7 * 5)}
      />
      {data?.baixa && <p className="info">Ara mateix consta que estàs de baixa. Quan tornis, aquí hi tornaràs a veure el teu horari.</p>}
      {loading && <Spinner />}
      {error && <ErrorBox msg={error} onRetry={reload} />}
      {data && (
        <div className="days">
          {visible.map((d) => {
            const { out, cats } = itemsOf(d);
            return (
              <div key={d} className={`dayrow ${d === today ? 'today' : ''} ${d < today ? 'past' : ''}`}>
                <div className="dnum"><b>{dayNum(d)}</b><span>{dayShort(d)}</span></div>
                <div className="shifts">
                  {!working(out).length && !cats.length && <span className="festa">{d === today ? 'Avui fas festa' : cap(out.find((x) => x.kind === 'fora')?.motiu || 'festa')}</span>}
                  {working(out).map((x) => (
                    <div className="shift" key={x.key}>
                      <span className="t">{TORN[x.torn]}</span>
                      <Loc l={x.lloc} />
                      {x.hores && <span className="hrs">{x.hores}</span>}
                      {x.kind === 'extra' && <span className="pill ok">Confirmat</span>}
                      {x.rot && <span className="pill gray">Rotatiu</span>}
                    </div>
                  ))}
                  {closedNotes(out).map((t) => <span key={t} className="note muted sm">{t}</span>)}
                  {(working(out).length > 0 || cats.length > 0) && out.filter((x) => x.kind === 'fora').map((x) => <span key={x.key} className="note muted sm">{x.torn === 'm' ? 'Migdia' : 'Vespre'}: no hi vas ({x.motiu})</span>)}
                  {cats.map((c) => (
                    <div className="shift" key={c.id}>
                      <span className="t">Càtering</span>
                      <span className="loc l-cat">{c.client}</span>
                      <span className="note">{c.lloc}{c.hora ? `, a les ${c.hora}` : ''}</span>
                    </div>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      )}
      {data && anyRot && <p className="muted sm">Rotatiu vol dir que una d'aquestes nits de la setmana fas festa, per torns amb els companys.</p>}
      {data && fix && <p className="muted sm">Aquí hi surt el teu horari amb els canvis que t'hagin posat: dies que no hi vas i serveis de més.</p>}
      {data && nothing && !fix && (
        <div className="empty">
          Aquesta setmana encara no tens res confirmat.
          {onGo && (canServeis || canCat) && <div style={{ marginTop: 10, display: 'flex', gap: 8, justifyContent: 'center', flexWrap: 'wrap' }}>
            {canServeis && <button className="btn sm main" onClick={() => onGo('serveis')}>Veure serveis oberts</button>}
            {canCat && <button className="btn sm ghost" onClick={() => onGo('cat')}>Veure càterings</button>}
          </div>}
        </div>
      )}
    </>
  );
}
