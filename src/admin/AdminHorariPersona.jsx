import { call } from '../api.js';
import WorkerPicker from '../WorkerPicker.jsx';
import Horari from '../worker/Horari.jsx';
import { Empty } from '../ui.jsx';
import { fullName, localCode, tipusLabel } from '../util.js';

// L'horari d'una persona, igual que el veu ella al mòbil
export default function AdminHorariPersona({ workers, today, sel, setSel }) {
  const actius = workers.filter((w) => w.actiu !== false);
  const w = workers.find((x) => x.id === sel);
  return (
    <>
      <div className="page-title">
        <h2>Horari per persona</h2>
        <span className="muted sm">Busca un treballador per veure el seu horari tal com el veu ell al mòbil.</span>
      </div>
      <div className="toolbar">
        <WorkerPicker workers={actius} value={sel || ''} onChange={setSel} placeholder="Escriu el nom d'un treballador" extra={(x) => [tipusLabel(x.tipus), ...(x.locals || []).map(localCode)].filter(Boolean).join(' · ')} />
      </div>
      {!w && <Empty>Tria un treballador per veure el seu horari.</Empty>}
      {w && (
        <div className="hp-wrap">
          <div className="hp-head">
            <strong>{fullName(w)}</strong>
            <span className="muted sm">{[tipusLabel(w.tipus), (w.arees || []).join(', '), (w.locals || []).join(', ')].filter(Boolean).join(' · ')}{w.baixa ? ' · De baixa' : ''}</span>
          </div>
          <div className="hp-phone">
            <Horari key={w.id} worker={w} today={today} load={(from, to) => call('a_horari', { treballador: w.id, from, to })} />
          </div>
        </div>
      )}
    </>
  );
}
