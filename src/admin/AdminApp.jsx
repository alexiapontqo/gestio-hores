import { useState } from 'react';
import { call, session } from '../api.js';
import { Brand, ErrorBox, Spinner, useLoad } from '../ui.jsx';
import { ICalendar, IClock, IDish, IGear, IPerson, ISheet, IUsers } from '../icons.jsx';
import AdminHorariPersona from './AdminHorariPersona.jsx';
import AdminCaterings from './AdminCaterings.jsx';
import AdminConfig from './AdminConfig.jsx';
import AdminHours from './AdminHours.jsx';
import AdminServeis from './AdminServeis.jsx';
import AdminWorkers from './AdminWorkers.jsx';
import Resum from './Resum.jsx';
import { todayISO } from '../util.js';

export default function AdminApp({ onLogout }) {
  const { data, error, reload, setData } = useLoad(() => call('a_boot'), []);
  const [tab, setTab] = useState('serveis');
  const [persona, setPersona] = useState('');
  const today = todayISO();
  const out = () => { session.clear(); onLogout(); };

  if (error) return <div className="wrap"><ErrorBox msg={error} onRetry={reload} /><button className="btn" onClick={out}>Sortir</button></div>;
  if (!data) return <div className="center"><Spinner /></div>;

  const setWorkers = (fn) => setData((d) => ({ ...d, workers: typeof fn === 'function' ? fn(d.workers) : fn }));
  const setConfig = (c) => setData((d) => ({ ...d, config: c }));
  const { workers, config } = data;

  const tabs = [
    ['serveis', 'Serveis', ICalendar],
    ['caterings', 'Càterings', IDish],
    ['treballadors', 'Treballadors', IUsers],
    ['persona', 'Horari per persona', IPerson],
    ['hores', 'Hores', IClock],
    ['resum', 'Resum i Excel', ISheet],
    ['config', 'Configuració', IGear],
  ];

  return (
    <div className="adm-shell">
      <aside className="side">
        <Brand sub="Administració" />
        <nav aria-label="Seccions">
          {tabs.map(([k, t, Icon]) => <button key={k} className={tab === k ? 'on' : ''} aria-current={tab === k ? 'page' : undefined} onClick={() => setTab(k)}><Icon />{t}</button>)}
        </nav>
        <div className="grow-sp" />
        <button className="out" onClick={out}>Sortir</button>
      </aside>
      <main className="adm-main">
        {tab === 'serveis' && <AdminServeis workers={workers} config={config} today={today} />}
        {tab === 'caterings' && <AdminCaterings workers={workers} today={today} />}
        {tab === 'treballadors' && <AdminWorkers workers={workers} setWorkers={setWorkers} config={config} reloadAll={reload} onHorari={(id) => { setPersona(id); setTab('persona'); }} />}
        {tab === 'persona' && <AdminHorariPersona workers={workers} today={today} sel={persona} setSel={setPersona} />}
        {tab === 'hores' && <AdminHours workers={workers} config={config} today={today} />}
        {tab === 'resum' && <Resum workers={workers} config={config} setConfig={setConfig} today={today} />}
        {tab === 'config' && <AdminConfig config={config} setConfig={setConfig} />}
      </main>
    </div>
  );
}
