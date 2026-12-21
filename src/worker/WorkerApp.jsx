import { useState } from 'react';
import { call, session } from '../api.js';
import { APP_TITLE, ErrorBox, Spinner, useLoad } from '../ui.jsx';
import { ICalendar, IClock, IDish, ITicket } from '../icons.jsx';
import DispCat from './DispCat.jsx';
import Horari from './Horari.jsx';
import HoursTab from './HoursTab.jsx';
import Serveis from './Serveis.jsx';
import { todayISO } from '../util.js';

export default function WorkerApp({ onLogout }) {
  const { data, error, reload } = useLoad(() => call('w_me'), []);
  const [tab, setTab] = useState('horari');
  const today = todayISO();

  const out = () => {
    session.clear();
    onLogout();
  };

  if (error) return <div className="wrap"><ErrorBox msg={error} onRetry={reload} /><button className="btn" onClick={out}>Sortir</button></div>;
  if (!data) return <div className="center"><Spinner /></div>;

  const { worker, config } = data;
  const tabs = [['horari', 'Horari', ICalendar]];
  if (worker.fa_restaurant) tabs.push(['serveis', 'Serveis', ITicket]);
  if (worker.fa_catering) tabs.push(['cat', 'Càterings', IDish]);
  tabs.push(['hores', 'Hores', IClock]);
  const go = (k) => { setTab(k); window.scrollTo(0, 0); };

  return (
    <>
      <header className="hdr">
        <div className="in">
          <div className="hwho"><img className="logo" src="/logo-o.svg" alt="" /><span className="tx"><small>{APP_TITLE}</small><strong>{worker.nom}</strong></span></div>
          <button className="out" onClick={out}>Sortir</button>
        </div>
      </header>
      <nav className="bnav" aria-label="Seccions">
        {tabs.map(([k, t, Icon]) => (
          <button key={k} className={tab === k ? 'on' : ''} aria-current={tab === k ? 'page' : undefined} onClick={() => go(k)}>
            <Icon />{t}
          </button>
        ))}
      </nav>
      <main className="wrap">
        {tab === 'horari' && <Horari worker={worker} today={today} onGo={go} canServeis={worker.fa_restaurant} canCat={worker.fa_catering} />}
        {tab === 'serveis' && <Serveis worker={worker} today={today} />}
        {tab === 'cat' && <DispCat />}
        {tab === 'hores' && <HoursTab config={config} today={today} />}
      </main>
    </>
  );
}
