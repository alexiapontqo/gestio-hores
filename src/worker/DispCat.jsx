import { call } from '../api.js';
import { Empty, ErrorBox, Spinner, useLoad, useToast } from '../ui.jsx';
import { ICheck } from '../icons.jsx';
import { cap, catSort, fmtLong } from '../util.js';

export default function DispCat() {
  const toast = useToast();
  const { data, loading, error, reload, setData } = useLoad(() => call('w_disp_cat'), []);

  async function answer(c, estat) {
    const prev = data;
    const cur = (data.mine.find((m) => m.catering === c.id) || {}).estat;
    const next = cur === estat ? null : estat; // tocar la mateixa opció la treu
    setData((d) => ({ ...d, mine: [...d.mine.filter((m) => m.catering !== c.id), ...(next ? [{ catering: c.id, estat: next }] : [])] }));
    try {
      await call('w_disp_cat_set', { catering: c.id, estat: next });
      if (next === 'si') toast('Apuntat. Et confirmaran si hi has d\'anar.');
    } catch (e) {
      setData(prev);
      toast(e.message, 'err');
    }
  }

  return (
    <>
      <div className="page-title"><h2>Càterings</h2></div>
      <p className="lead">Digues a cada càtering si estàs disponible o no. Quan et confirmin, et sortirà al teu horari.</p>
      {loading && <Spinner />}
      {error && <ErrorBox msg={error} onRetry={reload} />}
      {data && !data.caterings.length && <Empty>Ara mateix no hi ha cap càtering publicat.</Empty>}
      {data &&
        [...data.caterings].sort(catSort).map((c) => {
          const m = data.mine.find((x) => x.catering === c.id) || {};
          const st = m.confirmat ? 'ok' : m.estat === 'si' ? 'mine' : m.estat === 'no' ? 'no' : '';
          return (
            <div className={`ticket l-cat ${st}`} key={c.id}>
              <div className="tb">
                <span className="tt">{c.client}</span>
                <span className="ts">{cap(fmtLong(c.dia))}{c.hora ? `, a les ${c.hora}` : ''}</span>
                <span className="ts">{c.lloc}</span>
                {c.nota && <span className="tn">{c.nota}</span>}
              </div>
              <div className="stub">
                {m.confirmat ? (
                  <span className="stamp"><ICheck />Confirmat<small>Hi has d'anar</small></span>
                ) : (
                  <>
                    {!m.estat && (
                      <>
                        <button className="btn main sm" onClick={() => answer(c, 'si')}>Disponible</button>
                        <button className="btn sm" onClick={() => answer(c, 'no')}>No disponible</button>
                      </>
                    )}
                    {m.estat === 'si' && (
                      <>
                        <span className="stamp">Disponible<small>Pendent de confirmar</small></span>
                        <button className="link xs" onClick={() => answer(c, 'no')}>Canviar a no disponible</button>
                      </>
                    )}
                    {m.estat === 'no' && (
                      <>
                        <span className="stamp">No disponible</span>
                        <button className="link xs" onClick={() => answer(c, 'si')}>Canviar a disponible</button>
                      </>
                    )}
                  </>
                )}
              </div>
            </div>
          );
        })}
      {data && <p className="muted sm">Si al final no hi pots anar: si encara no t'han confirmat, treu-te tu mateix aquí. Si ja estàs confirmat, avisa per WhatsApp.</p>}
    </>
  );
}
