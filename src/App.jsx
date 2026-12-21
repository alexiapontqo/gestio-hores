import { useEffect, useState } from 'react';
import { call, session } from './api.js';
import { Brand, ToastProvider } from './ui.jsx';
import AdminApp from './admin/AdminApp.jsx';
import WorkerApp from './worker/WorkerApp.jsx';

function Shell({ title, lead, children, big }) {
  return (
    <div className="entry-page">
      <div className="entry-top">
        {big ? <img className="logo" src="/logo-o.svg" alt="" /> : <Brand />}
        <h1 className={big ? 'big' : ''}>{title}</h1>
        {lead && <p>{lead}</p>}
      </div>
      <div className="entry-body"><div>{children}</div></div>
    </div>
  );
}

function Landing({ onPick }) {
  return (
    <Shell big title="HORARIS GRUP QUINZE OUS" lead="Disponibilitat i registre d'hores">
      <button className="pick main" onClick={() => onPick('w')}>
        <b>Treballadors</b>
        <span>Entra amb el teu usuari i contrasenya</span>
        <i aria-hidden="true">&rarr;</i>
      </button>
      <button className="pick" onClick={() => onPick('a')}>
        <b>Administració</b>
        <span>Accés restringit</span>
        <i aria-hidden="true">&rarr;</i>
      </button>
    </Shell>
  );
}

function Login({ role, onBack, onDone }) {
  const [usuari, setUsuari] = useState('');
  const [pass, setPass] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const admin = role === 'a';

  async function submit(e) {
    e.preventDefault();
    setErr('');
    if (!admin && !usuari.trim()) return setErr('Escriu el teu nom d\'usuari.');
    if (!pass) return setErr('Escriu la contrasenya.');
    setBusy(true);
    try {
      const r = await call(admin ? 'login_admin' : 'login', admin ? { contrasenya: pass } : { usuari, contrasenya: pass });
      onDone({ role, token: r.token });
    } catch (x) {
      setErr(x.message);
      setBusy(false);
    }
  }

  return (
    <Shell title={admin ? 'Administració' : 'Entrar'}>
      <form className="box" onSubmit={submit} noValidate>
        <button type="button" className="back" onClick={onBack}>&larr; Tornar</button>
        {!admin && <label className="field"><span>Usuari</span><input type="text" placeholder="El teu nom i cognom" autoComplete="username" autoCapitalize="none" autoCorrect="off" value={usuari} onChange={(e) => setUsuari(e.target.value)} autoFocus /></label>}
        <label className="field"><span>Contrasenya</span><input type="password" autoComplete="current-password" value={pass} onChange={(e) => setPass(e.target.value)} autoFocus={admin} /></label>
        {err && <p className="err" role="alert">{err}</p>}
        <button className="btn main big" disabled={busy}>{busy ? 'Entrant...' : 'Entrar'}</button>
      </form>
    </Shell>
  );
}

export default function App() {
  const [sess, setSess] = useState(() => session.get());
  const [pick, setPick] = useState(null);

  useEffect(() => {
    const f = () => { setSess(null); setPick(null); };
    window.addEventListener('gh-logout', f);
    return () => window.removeEventListener('gh-logout', f);
  }, []);

  const logout = () => { setSess(null); setPick(null); };
  let screen;
  if (sess?.role === 'w') screen = <WorkerApp onLogout={logout} />;
  else if (sess?.role === 'a') screen = <AdminApp onLogout={logout} />;
  else if (!pick) screen = <Landing onPick={setPick} />;
  else screen = <Login role={pick} onBack={() => setPick(null)} onDone={(s) => { session.set(s); setSess(s); }} />;

  return <ToastProvider>{screen}</ToastProvider>;
}
