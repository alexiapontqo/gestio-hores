import { useState } from 'react';
import { call } from '../api.js';
import { Field, useToast } from '../ui.jsx';
import { fmtDM, addDays, DOW_NOM, downloadJSON, localCls, TORN } from '../util.js';

const DOWS = [1, 2, 3, 4, 5]; // dimarts a dissabte (0 = dilluns)

function DefaultServices({ restaurants, value, onChange }) {
  const has = (lloc, dow, torn) => value.some((x) => x.lloc === lloc && x.dow === dow && x.torn === torn);
  const toggle = (lloc, dow, torn) => onChange(has(lloc, dow, torn) ? value.filter((x) => !(x.lloc === lloc && x.dow === dow && x.torn === torn)) : [...value, { lloc, dow, torn }]);
  return (
    <div className="tw">
      <table>
        <thead><tr><th>Local</th>{DOWS.map((d) => <th key={d}>{DOW_NOM[d]}</th>)}</tr></thead>
        <tbody>
          {restaurants.map((l) => (
            <tr key={l}>
              <td><span className={`loc ${localCls(l)}`}>{l}</span></td>
              {DOWS.map((d) => (
                <td key={d}>
                  {['m', 'v'].map((t) => (
                    <label key={t} style={{ display: 'flex', gap: 6, alignItems: 'center', fontSize: '.88rem' }}>
                      <input type="checkbox" checked={has(l, d, t)} onChange={() => toggle(l, d, t)} />{TORN[t]}
                    </label>
                  ))}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function ListEditor({ title, hint, items, onChange, placeholder }) {
  const [v, setV] = useState('');
  const add = () => {
    const t = v.trim();
    if (t && !items.includes(t)) onChange([...items, t]);
    setV('');
  };
  return (
    <div className="card" style={{ boxShadow: 'none', border: '1px solid var(--line)' }}>
      <h2>{title}</h2>
      {hint && <p className="muted sm">{hint}</p>}
      <div className="chips">
        {items.map((i) => (
          <span className="chip x" key={i}>{i}<button aria-label={`Treure ${i}`} onClick={() => onChange(items.filter((x) => x !== i))}>&times;</button></span>
        ))}
      </div>
      <div style={{ display: 'flex', gap: 8 }}>
        <input type="text" value={v} placeholder={placeholder} onChange={(e) => setV(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && (e.preventDefault(), add())} />
        <button className="btn" onClick={add}>Afegir</button>
      </div>
    </div>
  );
}

export default function AdminConfig({ config, setConfig }) {
  const toast = useToast();
  const [restaurants, setR] = useState(config.restaurants);
  const [feines, setF] = useState(config.feines);
  const [km, setKm] = useState(String(config.preu_km));
  const [defs, setDefs] = useState(config.serveis_defecte || []);
  const [bk, setBk] = useState(false);
  async function backup() {
    setBk(true);
    try {
      const data = await call('a_backup');
      const d = new Date().toISOString().slice(0, 10);
      downloadJSON(data, `copia_seguretat_personal_${d}.json`);
      toast('Còpia de seguretat descarregada');
    } catch (e) {
      toast(e.message, 'err');
    }
    setBk(false);
  }
  const [busy, setBusy] = useState(false);

  async function save() {
    setBusy(true);
    try {
      const c = await call('a_config_save', { restaurants, feines, preu_km: Number(km), serveis_defecte: defs });
      setConfig(c);
      toast('Configuració guardada');
    } catch (e) {
      toast(e.message, 'err');
    }
    setBusy(false);
  }
  async function reopen(w) {
    try {
      const r = await call('a_week_close', { week: w, closed: false });
      setConfig({ ...config, tancades: r.tancades });
      toast('Setmana reoberta');
    } catch (e) {
      toast(e.message, 'err');
    }
  }

  return (
    <section className="card">
      <h2>Configuració</h2>
      <ListEditor title="Restaurants" hint="Els treballadors trien un d'aquests quan registren hores de restaurant." items={restaurants} onChange={setR} placeholder="Nom del restaurant" />
      <ListEditor title="Feines" hint="Llista de feines que poden triar (sala, cuina, barra...)." items={feines} onChange={setF} placeholder="Nova feina" />
      <Field label="Preu per km (€)" hint="S'aplica als km amb cotxe propi dels càterings. Es veu a l'Excel."><input type="number" step="0.01" min="0" value={km} onChange={(e) => setKm(e.target.value)} style={{ maxWidth: 160 }} /></Field>
      <div className="card" style={{ boxShadow: 'none', border: '1px solid var(--line)' }}>
        <h2>Serveis oberts per defecte</h2>
        <p className="muted sm">Cada setmana s'obren sols aquests serveis perquè els extres s'hi apuntin. Els dies concrets els pots obrir o tancar a la pestanya Serveis.</p>
        <DefaultServices restaurants={restaurants} value={defs} onChange={setDefs} />
      </div>
      <button className="btn green" onClick={save} disabled={busy}>{busy ? 'Guardant...' : 'Guardar configuració'}</button>
      <div className="card" style={{ boxShadow: 'none', border: '1px solid var(--line)' }}>
        <h2>Còpia de seguretat</h2>
        <p className="muted sm">Descarrega totes les dades (treballadors, hores, càterings i serveis) en un fitxer. Fes-ne una de tant en tant i guarda-la.</p>
        <button className="btn ghost" onClick={backup} disabled={bk} style={{ justifySelf: 'start' }}>{bk ? 'Preparant...' : 'Descarregar còpia de seguretat'}</button>
      </div>
      <div className="card" style={{ boxShadow: 'none', border: '1px solid var(--line)' }}>
        <h2>Setmanes tancades</h2>
        {!(config.tancades || []).length ? <p className="muted sm">Cap setmana tancada. Es tanquen des de la pestanya Resum.</p> : (
          [...config.tancades].sort().reverse().map((w) => (
            <div className="avrow" key={w}><span>{fmtDM(w)} a {fmtDM(addDays(w, 6))}</span><button className="btn sm" onClick={() => reopen(w)}>Reobrir</button></div>
          ))
        )}
      </div>
      <p className="muted sm">La contrasenya de l'administrador es canvia a Vercel (variable ADMIN_PASSWORD).</p>
    </section>
  );
}
