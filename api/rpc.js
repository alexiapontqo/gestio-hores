import { list, get, insert, update, remove, getConfig, saveConfig } from './_db.js';
import {
  HttpError, bad, sign, verify, adminPassword, safeEqual, throttle, norm,
  isDate, isTime, addDays, mondayOf, todayMadrid, span, calcHores,
} from './_lib.js';

const fullName = (w) => [w.nom, w.cognom1, w.cognom2].filter(Boolean).join(' ');
const TIPUS = ['fix', 'extra_fix', 'extra'];
const DIES = ['dt', 'dc', 'dj', 'dv', 'ds'];
const TORNS = ['m', 'v'];
// Què veu el treballador: serveis de restaurant i/o càterings
const veuServeis = (w) => !!w.fa_restaurant;
// Els extres sempre veuen els càterings; la resta, segons la fitxa (si no hi ha res marcat, els que no són fixos)
const veuCaterings = (w) => w.tipus === 'extra' || (typeof w.fa_catering === 'boolean' ? w.fa_catering : !!(w.tipus && w.tipus !== 'fix'));
// Serveis de restaurant que veu: els dels seus locals (si no en té cap de restaurant, tots)
const localsServeis = (w, cfg) => (w.locals || []).filter((l) => (cfg.restaurants || []).includes(l));
const pubWorker = (w) => ({
  id: w.id, nom: fullName(w), tipus: w.tipus || '', arees: w.arees || [], locals: w.locals || [], horari: w.horari || {}, baixa: !!w.baixa,
  fa_restaurant: veuServeis(w), fa_catering: veuCaterings(w),
});
const pubConfig = (c) => ({ restaurants: c.restaurants, feines: c.feines, tancades: c.tancades });
const strip = ({ _col, ...o }) => o;

function range(p, maxDays = 400) {
  if (!isDate(p.from) || !isDate(p.to) || p.from > p.to) throw bad('Període no vàlid.');
  if (Date.parse(p.to) - Date.parse(p.from) > maxDays * 86400000) throw bad('Període massa llarg.');
  return { gte: p.from, lte: p.to };
}

/* ================= LOGIN ================= */
const ipOf = (req) => String(req.headers?.['x-forwarded-for'] || req.socket?.remoteAddress || 'x').split(',')[0].trim();

async function login(p, req) {
  throttle('w:' + ipOf(req));
  const user = norm(p.usuari);
  const pass = String(p.contrasenya || '').trim();
  if (!user || !pass) throw bad('Escriu l\'usuari i la contrasenya.');
  const workers = await list('treballadors');
  const w = workers.find((x) => x.actiu !== false && norm(x.usuari) === user && String(x.contrasenya) === pass);
  if (!w) throw new HttpError(401, 'Usuari o contrasenya incorrectes.');
  return { token: sign({ r: 'w', id: w.id }, 30 * 86400) };
}

async function loginAdmin(p, req) {
  throttle('a:' + ipOf(req), 8);
  const real = adminPassword();
  if (!real) throw new HttpError(500, 'Falta configurar ADMIN_PASSWORD a Vercel.');
  if (!safeEqual(String(p.contrasenya || ''), real)) throw new HttpError(401, 'Contrasenya incorrecta.');
  return { token: sign({ r: 'a' }, 7 * 86400) };
}

/* ================= HORES (compartit) ================= */
async function saveHour(p, workerId, admin) {
  const cfg = await getConfig();
  const tipus = p.tipus;
  if (tipus !== 'restaurant' && tipus !== 'catering') throw bad('Tipus no vàlid.');

  let dia = p.dia;
  let lloc = '';
  let catering = '';
  if (tipus === 'catering') {
    const cat = await get(p.catering);
    if (!cat || cat._col !== 'caterings') throw bad('Selecciona un càtering.');
    dia = cat.dia;
    catering = cat.id;
  } else {
    lloc = String(p.lloc || '').trim();
    if (!lloc) throw bad('Selecciona el restaurant.');
  }
  if (!isDate(dia)) throw bad('Data no vàlida.');
  const feina = String(p.feina || '').trim();
  if (!feina) throw bad('Selecciona la feina.');
  if (!isTime(p.entrada) || !isTime(p.sortida)) throw bad('Indica l\'hora d\'inici i de final.');
  if (p.entrada === p.sortida) throw bad('L\'hora d\'inici i la de final no poden ser iguals.');
  const hores = calcHores(p.entrada, p.sortida);
  if (hores > 18) throw bad('Un torn no pot passar de 18 hores. Revisa les hores.');

  let cotxe = false;
  let km = 0;
  if (tipus === 'catering' && p.cotxe) {
    cotxe = true;
    km = Math.round(Number(p.km) * 10) / 10;
    if (!(km > 0)) throw bad('Indica els km que has fet amb el cotxe.');
    if (km > 1000) throw bad('Els km semblen massa alts. Revisa\'ls.');
  }
  const nota = String(p.nota || '').trim().slice(0, 300);

  let existing = null;
  if (p.id) {
    existing = await get(p.id);
    if (!existing || existing._col !== 'hores' || existing.treballador !== workerId) throw bad('No s\'ha trobat l\'entrada.');
  }

  if (!admin) {
    if (dia > todayMadrid()) throw bad('No es poden registrar hores de dies que encara no han passat.');
    const tanc = cfg.tancades || [];
    if (tanc.includes(mondayOf(dia)) || (existing && tanc.includes(mondayOf(existing.dia))))
      throw bad('Aquesta setmana ja està tancada. Contacta amb l\'administració.');
  }

  // solapaments el mateix dia
  const [s, e] = span(p.entrada, p.sortida);
  const same = await list('hores', { treballador: workerId, dia });
  for (const o of same) {
    if (existing && o.id === existing.id) continue;
    const [s2, e2] = span(o.entrada, o.sortida);
    if (s < e2 && s2 < e) throw bad(`Aquest horari se sobreposa amb un altre que ja tens registrat (${o.entrada}–${o.sortida}).`);
  }

  const rec = { treballador: workerId, dia, tipus, lloc, catering, feina, entrada: p.entrada, sortida: p.sortida, hores, cotxe, km, nota };
  const saved = existing ? await update(existing.id, rec) : await insert('hores', { ...rec, creat_per: admin ? 'admin' : 'treballador' });
  return strip(saved);
}

async function deleteHour(p, workerId, admin) {
  const h = await get(p.id);
  if (!h || h._col !== 'hores') throw bad('No s\'ha trobat l\'entrada.');
  if (!admin) {
    if (h.treballador !== workerId) throw bad('No s\'ha trobat l\'entrada.');
    const cfg = await getConfig();
    if ((cfg.tancades || []).includes(mondayOf(h.dia))) throw bad('Aquesta setmana ja està tancada. Contacta amb l\'administració.');
  }
  await remove(h.id);
  return { deleted: true };
}

/* ================= SERVEIS DE RESTAURANT ================= */
// Un servei és dia + torn (m = migdia, v = vespre) + local.
// Per defecte estan oberts els de config.serveis_defecte (dia de la setmana 0 = dilluns ... 6 = diumenge).
// La taula "serveis" guarda només els canvis: obert/tancat i una nota.
const dowOf = (iso) => (new Date(iso + 'T00:00:00Z').getUTCDay() + 6) % 7;
const keyOf = (o) => `${o.dia}|${o.torn}|${o.lloc}`;
function isDefault(cfg, dia, torn, lloc) {
  const d = dowOf(dia);
  return (cfg.serveis_defecte || []).some((x) => x.lloc === lloc && Number(x.dow) === d && x.torn === torn);
}
async function effectiveServices(cfg, from, to) {
  const recs = await list('serveis', { dia: { gte: from, lte: to } });
  const map = new Map(recs.map((r) => [keyOf(r), r]));
  const out = [];
  for (let dia = from; dia <= to; dia = addDays(dia, 1)) {
    for (const lloc of cfg.restaurants || []) {
      for (const torn of TORNS) {
        const r = map.get(keyOf({ dia, torn, lloc }));
        const def = isDefault(cfg, dia, torn, lloc);
        const tancat = !!r?.local_tancat;
        const obert = tancat ? false : r ? r.obert !== false : def;
        out.push({ dia, torn, lloc, obert, defecte: def, nota: r?.nota || '', local_tancat: tancat });
      }
    }
  }
  return out;
}
async function serviceOpen(cfg, dia, torn, lloc) {
  const r = (await list('serveis', { dia, torn, lloc }))[0];
  if (r?.local_tancat) return false;
  return r ? r.obert !== false : isDefault(cfg, dia, torn, lloc);
}
function checkSlot(p, cfg) {
  if (!isDate(p.dia)) throw bad('Data no vàlida.');
  if (!TORNS.includes(p.torn)) throw bad('Torn no vàlid.');
  if (!(cfg.restaurants || []).includes(p.lloc)) throw bad('Local no vàlid.');
}

/* ================= TREBALLADOR ================= */
const W = {
  async w_me(s) {
    const cfg = await getConfig();
    return { worker: pubWorker(s.worker), config: pubConfig(cfg), today: todayMadrid() };
  },
  async w_hours(s, p) {
    const r = range(p, 62);
    return (await list('hores', { treballador: s.worker.id, dia: r })).map(strip);
  },
  async w_hour_save(s, p) {
    return saveHour(p, s.worker.id, false);
  },
  async w_hour_delete(s, p) {
    return deleteHour(p, s.worker.id, false);
  },
  async w_caterings(s, p) {
    return (await list('caterings', { dia: range(p, 62) })).map(strip);
  },
  async w_disp_rest(s, p) {
    return (await list('disp_rest', { treballador: s.worker.id, dia: range(p, 62) })).map(strip);
  },
  async w_disp_rest_set(s, p) {
    if (!isDate(p.dia)) throw bad('Data no vàlida.');
    if (p.dia < todayMadrid()) throw bad('Aquest dia ja ha passat.');
    const cur = (await list('disp_rest', { treballador: s.worker.id, dia: p.dia }))[0];
    const dinar = !!p.dinar;
    const sopar = !!p.sopar;
    if (!dinar && !sopar) {
      if (cur) await remove(cur.id);
      return { dia: p.dia, dinar: false, sopar: false };
    }
    const rec = { treballador: s.worker.id, dia: p.dia, dinar, sopar };
    return strip(cur ? await update(cur.id, rec) : await insert('disp_rest', rec));
  },
  async w_disp_cat(s) {
    if (!veuCaterings(s.worker)) return { caterings: [], mine: [] };
    const today = todayMadrid();
    const caterings = await list('caterings', { dia: { gte: today } });
    const mine = await list('disp_cat', { treballador: s.worker.id, dia: { gte: today } });
    return { caterings: caterings.map(strip), mine: mine.map(strip) };
  },
  async w_disp_cat_set(s, p) {
    if (!veuCaterings(s.worker)) throw bad('No tens accés als càterings.');
    const cat = await get(p.catering);
    if (!cat || cat._col !== 'caterings') throw bad('Càtering no trobat.');
    if (cat.dia < todayMadrid()) throw bad('Aquest càtering ja ha passat.');
    const cur = (await list('disp_cat', { treballador: s.worker.id, catering: cat.id }))[0];
    if (cur?.confirmat) throw bad('Ja estàs confirmat en aquest càtering. Si no hi pots anar, avisa l\'administració.');
    if (p.estat !== 'si' && p.estat !== 'no') {
      if (cur) await remove(cur.id);
      return { catering: cat.id, estat: null };
    }
    const rec = { treballador: s.worker.id, catering: cat.id, dia: cat.dia, estat: p.estat, confirmat: false };
    return strip(cur ? await update(cur.id, rec) : await insert('disp_cat', rec));
  },

  // Serveis de restaurant oberts (on falta gent) i els meus apunts
  async w_serveis(s) {
    if (!veuServeis(s.worker)) return { serveis: [], mine: [] };
    const cfg = await getConfig();
    const from = todayMadrid();
    // 5 setmanes; a partir del dia 20 també tot el mes que ve, perquè s'hi puguin apuntar abans que comenci
    let to = addDays(mondayOf(from), 7 * 5 - 1);
    const [y, m, d] = from.split('-').map(Number);
    const endNext = new Date(Date.UTC(y, m + 1, 0)).toISOString().slice(0, 10);
    if (d >= 20 && endNext > to) to = endNext;
    const meus = localsServeis(s.worker, cfg);
    const serveis = (await effectiveServices(cfg, from, to)).filter((x) => x.obert && (!meus.length || meus.includes(x.lloc)));
    const mine = await list('apunts', { treballador: s.worker.id, dia: { gte: from } });
    return { serveis, mine: mine.map(strip), locals: meus };
  },
  async w_apunt_set(s, p) {
    if (!veuServeis(s.worker)) throw bad('No tens accés als serveis de restaurant.');
    const cfg = await getConfig();
    checkSlot(p, cfg);
    const meus = localsServeis(s.worker, cfg);
    if (p.on && meus.length && !meus.includes(p.lloc)) throw bad('Només et pots apuntar als serveis dels teus locals.');
    if (p.dia < todayMadrid()) throw bad('Aquest dia ja ha passat.');
    const cur = (await list('apunts', { treballador: s.worker.id, dia: p.dia, torn: p.torn, lloc: p.lloc }))[0];
    if (!p.on) {
      if (cur?.confirmat) throw bad('Ja estàs confirmat en aquest servei. Si no hi pots anar, avisa l\'administració.');
      if (cur) await remove(cur.id);
      return { removed: true };
    }
    if (cur) return strip(cur);
    if (!(await serviceOpen(cfg, p.dia, p.torn, p.lloc))) throw bad('Aquest servei ja no està obert.');
    return strip(await insert('apunts', { treballador: s.worker.id, dia: p.dia, torn: p.torn, lloc: p.lloc, confirmat: false }));
  },

  // El meu horari: horari fix + serveis i càterings confirmats
  async w_horari(s, p) {
    return horariOf(s.worker, p);
  },
};

// Horari d'una persona tal com el veu ella: el seu fix, serveis i càterings confirmats, festius i dies que no hi va
async function horariOf(w, p) {
  const r = range(p, 62);
  const [apunts, disp, serveis, abs] = await Promise.all([
    list('apunts', { treballador: w.id, dia: r }),
    list('disp_cat', { treballador: w.id, dia: r }),
    list('serveis', { dia: r }),
    list('absencies', { treballador: w.id, dia: r }),
  ]);
  const tancats = serveis.filter((x) => x.local_tancat).map((x) => ({ dia: x.dia, torn: x.torn, lloc: x.lloc }));
  const conf = disp.filter((d) => d.confirmat);
  const cats = [];
  for (const d of conf) {
    const c = await get(d.catering);
    if (c && c._col === 'caterings') cats.push(strip(c));
  }
  return { horari: w.baixa ? {} : w.horari || {}, baixa: !!w.baixa, serveis: apunts.filter((a) => a.confirmat).map(strip), caterings: cats, tancats, absencies: abs.map(strip) };
}

/* ================= FITXA ================= */
const txt = (v, n) => String(v ?? '').trim().slice(0, n);
function cleanHorari(h) {
  const out = {};
  if (!h || typeof h !== 'object') return out;
  for (const d of DIES) {
    const x = h[d];
    if (!x || typeof x !== 'object') continue;
    const o = {};
    if (x.m) { o.m = txt(x.m, 40); if (x.mh) o.mh = txt(x.mh, 20); }
    if (x.v) { o.v = txt(x.v, 40); if (x.vh) o.vh = txt(x.vh, 20); if (x.vr) o.vr = true; }
    if (o.m || o.v) out[d] = o;
  }
  return out;
}
function cleanFitxa(p) {
  const arr = (a, n) => (Array.isArray(a) ? [...new Set(a.map((x) => txt(x, 40)).filter(Boolean))].slice(0, n) : []);
  const inici = isDate(p.inici_contracte) ? p.inici_contracte : '';
  return {
    tipus: TIPUS.includes(p.tipus) ? p.tipus : '',
    arees: arr(p.arees, 10),
    locals: arr(p.locals, 10),
    horari: cleanHorari(p.horari),
    sou_net: txt(p.sou_net, 60),
    inici_contracte: inici,
    sobrenom: '',
    baixa: !!p.baixa,
  };
}

/* ================= ADMINISTRADOR ================= */
const A = {
  async a_boot() {
    const [workers, cfg] = await Promise.all([list('treballadors'), getConfig()]);
    const { _id, ...config } = cfg;
    return { workers: workers.map(strip), config, today: todayMadrid() };
  },

  async a_config_save(s, p) {
    const clean = (arr, what) => {
      if (!Array.isArray(arr)) throw bad(`Llista de ${what} no vàlida.`);
      const out = [...new Set(arr.map((x) => String(x).trim()).filter(Boolean))];
      if (!out.length) throw bad(`Cal almenys un element a ${what}.`);
      if (out.length > 60) throw bad(`Massa elements a ${what}.`);
      return out;
    };
    const preu_km = Number(p.preu_km);
    if (!(preu_km >= 0 && preu_km <= 5)) throw bad('Preu per km no vàlid.');
    const restaurants = clean(p.restaurants, 'restaurants');
    const patch = { restaurants, feines: clean(p.feines, 'feines'), preu_km };
    if (Array.isArray(p.serveis_defecte)) {
      patch.serveis_defecte = p.serveis_defecte
        .filter((x) => restaurants.includes(x.lloc) && TORNS.includes(x.torn) && Number(x.dow) >= 0 && Number(x.dow) <= 6)
        .map((x) => ({ lloc: x.lloc, dow: Number(x.dow), torn: x.torn }));
    }
    const cfg = await saveConfig(patch);
    const { _id, ...config } = cfg;
    return config;
  },

  async a_week_close(s, p) {
    if (!isDate(p.week) || mondayOf(p.week) !== p.week) throw bad('Setmana no vàlida.');
    const cfg = await getConfig();
    const set = new Set(cfg.tancades || []);
    p.closed ? set.add(p.week) : set.delete(p.week);
    const next = await saveConfig({ tancades: [...set].sort() });
    return { tancades: next.tancades };
  },

  async a_worker_save(s, p) {
    const nom = String(p.nom || '').trim();
    const usuari = String(p.usuari || '').trim().replace(/\s+/g, ' ');
    const contrasenya = String(p.contrasenya || '').trim();
    if (!nom) throw bad('Falta el nom.');
    if (!usuari) throw bad('Falta l\'usuari.');
    if (contrasenya.length < 3 || contrasenya.length > 30) throw bad('La contrasenya ha de tenir entre 3 i 30 caràcters.');
    const preu_hora = Math.round(Number(p.preu_hora) * 100) / 100;
    if (!(preu_hora >= 0 && preu_hora <= 200)) throw bad('Preu per hora no vàlid.');

    const all = await list('treballadors');
    const clash = all.find((w) => w.id !== p.id && norm(w.usuari) === norm(usuari) && String(w.contrasenya) === contrasenya);
    if (clash) throw bad('Ja hi ha algú amb aquest mateix usuari i contrasenya. Canvia la contrasenya.');

    const rec = {
      nom,
      cognom1: String(p.cognom1 || '').trim(),
      cognom2: String(p.cognom2 || '').trim(),
      usuari,
      contrasenya,
      preu_hora,
      nota: String(p.nota || '').trim().slice(0, 1000),
      fa_restaurant: !!p.fa_restaurant,
      fa_catering: !!p.fa_catering,
      actiu: p.actiu !== false,
      ...cleanFitxa(p),
    };
    if (p.id) {
      const cur = await get(p.id);
      if (!cur || cur._col !== 'treballadors') throw bad('Treballador no trobat.');
      return strip(await update(p.id, rec));
    }
    const codi = Math.max(0, ...all.map((w) => w.codi || 0)) + 1;
    return strip(await insert('treballadors', { ...rec, codi }));
  },

  async a_worker_delete(s, p) {
    const w = await get(p.id);
    if (!w || w._col !== 'treballadors') throw bad('Treballador no trobat.');
    const has = await list('hores', { treballador: w.id }, { limit: 1 });
    if (has.length) throw bad('Aquest treballador té hores registrades. Desactiva\'l en comptes d\'eliminar-lo.');
    for (const col of ['disp_rest', 'disp_cat', 'apunts', 'absencies']) {
      for (const r of await list(col, { treballador: w.id })) await remove(r.id);
    }
    await remove(w.id);
    return { deleted: true };
  },

  async a_horari(s, p) {
    const w = await get(p.treballador);
    if (!w || w._col !== 'treballadors') throw bad('Treballador no trobat.');
    return horariOf(w, p);
  },
  async a_hours(s, p) {
    return (await list('hores', { dia: range(p, 400) })).map(strip);
  },
  async a_hour_save(s, p) {
    const w = await get(p.treballador);
    if (!w || w._col !== 'treballadors') throw bad('Selecciona el treballador.');
    return saveHour(p, w.id, true);
  },
  async a_hour_delete(s, p) {
    return deleteHour(p, null, true);
  },

  async a_caterings(s, p) {
    const r = range(p, 800);
    const [caterings, disp, hores] = await Promise.all([
      list('caterings', { dia: r }),
      list('disp_cat', { dia: r }),
      list('hores', { dia: r, tipus: 'catering' }),
    ]);
    return { caterings: caterings.map(strip), disp: disp.map(strip), hores: hores.map(strip) };
  },
  // Carregar molts càterings de cop (des d'un fitxer). No duplica: si aquell dia ja n'hi ha un amb un nom semblant, se salta.
  async a_cat_import(s, p) {
    if (!Array.isArray(p.caterings) || !p.caterings.length || p.caterings.length > 300) throw bad('Fitxer no vàlid.');
    const GEN = new Set(['casament', 'sopar', 'dinar', 'catering', 'empresa', 'festa', 'anys', 'emportar', 'jubilacio', 'nadal']);
    const words = (x) => norm(x).replace(/[^a-z0-9 ]/g, ' ').split(' ').filter((w) => w.length >= 4 && !GEN.has(w));
    const all = await list('caterings');
    const out = { creats: 0, ja: [] };
    for (const c of p.caterings) {
      if (!isDate(c.dia)) continue;
      const client = String(c.client || '').trim().slice(0, 80);
      if (!client) continue;
      const wc = words(client);
      const dup = all.find((x) => x.dia === c.dia && (norm(x.client) === norm(client) || words(x.client).some((w) => wc.includes(w))));
      if (dup) { out.ja.push(`${c.dia.split('-').reverse().join('/')} ${client}`); continue; }
      const rec = {
        dia: c.dia,
        client,
        lloc: String(c.lloc || '').trim().slice(0, 80) || 'Per concretar',
        hora: isTime(c.hora) ? c.hora : '',
        nota: String(c.nota || '').trim().slice(0, 300),
      };
      all.push(await insert('caterings', rec));
      out.creats++;
    }
    return out;
  },
  async a_catering_save(s, p) {
    if (!isDate(p.dia)) throw bad('Data no vàlida.');
    const client = String(p.client || '').trim();
    const lloc = String(p.lloc || '').trim();
    if (!client) throw bad('Falta el nom del client.');
    if (!lloc) throw bad('Falta el lloc.');
    const rec = {
      dia: p.dia,
      client: client.slice(0, 80),
      lloc: lloc.slice(0, 80),
      hora: isTime(p.hora) ? p.hora : '',
      nota: String(p.nota || '').trim().slice(0, 300),
    };
    if (p.id) {
      const cur = await get(p.id);
      if (!cur || cur._col !== 'caterings') throw bad('Càtering no trobat.');
      const saved = await update(p.id, rec);
      if (cur.dia !== rec.dia) {
        for (const h of await list('hores', { catering: cur.id })) await update(h.id, { dia: rec.dia });
        for (const d of await list('disp_cat', { catering: cur.id })) await update(d.id, { dia: rec.dia });
      }
      return strip(saved);
    }
    return strip(await insert('caterings', rec));
  },
  async a_catering_delete(s, p) {
    const c = await get(p.id);
    if (!c || c._col !== 'caterings') throw bad('Càtering no trobat.');
    const has = await list('hores', { catering: c.id }, { limit: 1 });
    if (has.length) throw bad('Aquest càtering té hores registrades. No es pot eliminar.');
    for (const d of await list('disp_cat', { catering: c.id })) await remove(d.id);
    await remove(c.id);
    return { deleted: true };
  },

  async a_disp_rest(s, p) {
    return (await list('disp_rest', { dia: range(p, 62) })).map(strip);
  },

  /* ---- serveis de restaurant ---- */
  async a_serveis(s, p) {
    const r = range(p, 62);
    const cfg = await getConfig();
    const [serveis, apunts, absencies, caterings, disp] = await Promise.all([
      effectiveServices(cfg, r.gte, r.lte), list('apunts', { dia: r }), list('absencies', { dia: r }), list('caterings', { dia: r }), list('disp_cat', { dia: r }),
    ]);
    return { serveis, apunts: apunts.map(strip), absencies: absencies.map(strip), caterings: caterings.map(strip), cat_disp: disp.map(strip), cat_confirmats: disp.filter((d) => d.confirmat).map(strip) };
  },
  async a_servei_set(s, p) {
    const cfg = await getConfig();
    checkSlot(p, cfg);
    const cur = (await list('serveis', { dia: p.dia, torn: p.torn, lloc: p.lloc }))[0];
    const local_tancat = !!p.local_tancat;
    const obert = local_tancat ? false : !!p.obert;
    const nota = txt(p.nota, 120);
    if (!obert) {
      const ap = await list('apunts', { dia: p.dia, torn: p.torn, lloc: p.lloc });
      if (ap.some((a) => a.confirmat)) throw bad('Hi ha gent confirmada en aquest servei. Treu-los abans de tancar-lo.');
      for (const a of ap) await remove(a.id);
    }
    const rec = { dia: p.dia, torn: p.torn, lloc: p.lloc, obert, nota, local_tancat };
    const def = isDefault(cfg, p.dia, p.torn, p.lloc);
    if (obert === def && !nota && !local_tancat) {
      if (cur) await remove(cur.id);
    } else if (cur) await update(cur.id, rec);
    else await insert('serveis', rec);
    return { ...rec, defecte: def };
  },
  async a_apunt_set(s, p) {
    const cfg = await getConfig();
    checkSlot(p, cfg);
    const w = await get(p.treballador);
    if (!w || w._col !== 'treballadors') throw bad('Treballador no trobat.');
    const cur = (await list('apunts', { treballador: w.id, dia: p.dia, torn: p.torn, lloc: p.lloc }))[0];
    if (p.estat === 'cap') {
      if (cur) await remove(cur.id);
      return { removed: true };
    }
    const confirmat = p.estat === 'confirmat';
    const rec = { treballador: w.id, dia: p.dia, torn: p.torn, lloc: p.lloc, confirmat, ...(cur ? {} : { afegit_per: 'admin' }) };
    return strip(cur ? await update(cur.id, rec) : await insert('apunts', rec));
  },

  // Un fix que no ve a un torn del seu horari (vacances, festa, permís...)
  async a_absencia_set(s, p) {
    const cfg = await getConfig();
    checkSlot(p, cfg);
    const w = await get(p.treballador);
    if (!w || w._col !== 'treballadors') throw bad('Treballador no trobat.');
    const cur = (await list('absencies', { treballador: w.id, dia: p.dia, torn: p.torn, lloc: p.lloc }))[0];
    if (!p.on) {
      if (cur) await remove(cur.id);
      return { removed: true };
    }
    const rec = { treballador: w.id, dia: p.dia, torn: p.torn, lloc: p.lloc, motiu: txt(p.motiu, 40) || 'festa' };
    return strip(cur ? await update(cur.id, rec) : await insert('absencies', rec));
  },

  /* ---- càterings: confirmar gent ---- */
  async a_cat_confirm(s, p) {
    const cat = await get(p.catering);
    if (!cat || cat._col !== 'caterings') throw bad('Càtering no trobat.');
    const w = await get(p.treballador);
    if (!w || w._col !== 'treballadors') throw bad('Treballador no trobat.');
    const cur = (await list('disp_cat', { treballador: w.id, catering: cat.id }))[0];
    if (p.estat === 'cap') {
      if (cur) await remove(cur.id);
      return { removed: true };
    }
    const confirmat = p.estat === 'confirmat';
    // Si l'havia afegit l'administració i ara es treu, no queda com a "disponible": s'esborra
    if (!confirmat && cur?.afegit_per === 'admin') {
      await remove(cur.id);
      return { removed: true };
    }
    const rec = { treballador: w.id, catering: cat.id, dia: cat.dia, estat: cur?.estat === 'no' && !confirmat ? 'no' : 'si', confirmat, ...(!cur && confirmat ? { afegit_per: 'admin' } : {}) };
    return strip(cur ? await update(cur.id, rec) : await insert('disp_cat', rec));
  },

  /* ---- importar fitxes ---- */
  async a_import(s, p) {
    if (!Array.isArray(p.items) || p.items.length > 300) throw bad('Fitxer no vàlid.');
    const all = await list('treballadors');
    const used = new Set(all.map((w) => String(w.contrasenya)));
    const out = { actualitzats: 0, creats: [], serveis: 0, canvis: 0, avisos: [] };
    const pendents = []; // canvis per dia, s'apliquen quan ja hi ha tots els treballadors i serveis
    let codi = Math.max(0, ...all.map((w) => w.codi || 0));
    for (const it of p.items) {
      const f = cleanFitxa(it);
      const extra = {};
      if (typeof it.fa_restaurant === 'boolean') extra.fa_restaurant = it.fa_restaurant;
      if (typeof it.fa_catering === 'boolean') extra.fa_catering = it.fa_catering;
      if (it.nota) extra.nota = txt(it.nota, 1000);
      if (it.id) {
        const cur = all.find((w) => w.id === it.id);
        if (!cur) continue;
        const patch = { tipus: f.tipus || cur.tipus || '', arees: f.arees.length ? f.arees : cur.arees || [], locals: f.locals.length ? f.locals : cur.locals || [], ...extra };
        if (Object.keys(f.horari).length) patch.horari = f.horari;
        // El nom del fitxer és el bo: nom i cognoms complets, sense sobrenoms. L'usuari no es toca.
        const nouNom = it.canviar_nom === false ? '' : txt(it.nom, 40);
        if (nouNom) Object.assign(patch, { nom: nouNom, cognom1: txt(it.cognom1, 40), cognom2: txt(it.cognom2, 40) });
        patch.sobrenom = '';
        if (typeof it.baixa === 'boolean') patch.baixa = it.baixa;
        if (extra.nota && cur.nota && !cur.nota.includes(extra.nota)) patch.nota = `${cur.nota} | ${extra.nota}`.slice(0, 1000);
        await update(cur.id, patch);
        out.actualitzats++;
        pendents.push({ wid: cur.id, it });
      } else if (it.crear) {
        const nom = txt(it.nom, 40);
        if (!nom) continue;
        const cognom1 = txt(it.cognom1, 40);
        let pass;
        do pass = String(1000 + Math.floor(Math.random() * 9000)); while (used.has(pass));
        used.add(pass);
        const rec = { nom, cognom1, cognom2: '', usuari: [nom, cognom1].filter(Boolean).join(' '), contrasenya: pass, preu_hora: 12, nota: '',
          fa_restaurant: false, fa_catering: false, actiu: true, ...f, sou_net: '', inici_contracte: '', ...extra, codi: ++codi };
        const w = await insert('treballadors', rec);
        pendents.push({ wid: w.id, it });
        out.creats.push({ nom: [nom, cognom1].filter(Boolean).join(' '), usuari: rec.usuari, contrasenya: pass, id: w.id });
      }
    }
    if (Array.isArray(p.serveis)) {
      const cfg = await getConfig();
      for (const x of p.serveis.slice(0, 200)) {
        try {
          checkSlot(x, cfg);
          await A.a_servei_set(s, { ...x, obert: x.obert !== false });
          out.serveis++;
        } catch { /* servei no vàlid o amb gent confirmada: es deixa com està */ }
      }
    }
    // Qui va cada dia: va = true -> confirmat al servei (amb hores si n'hi ha); va = false -> no ve al seu torn fix
    const cfg = await getConfig();
    const catCache = new Map();
    for (const { wid, it } of pendents) {
      const nom = [it.nom, it.cognom1].filter(Boolean).join(' ');
      for (const c of (Array.isArray(it.canvis) ? it.canvis : []).slice(0, 400)) {
        try {
          if (c.cat) {
            if (!isDate(c.cat)) continue;
            if (!catCache.has(c.cat)) catCache.set(c.cat, await list('caterings', { dia: c.cat }));
            const cats = catCache.get(c.cat);
            if (cats.length !== 1) {
              out.avisos.push(`${nom}: càtering del ${c.cat.split('-').reverse().join('/')} ${cats.length ? '(n\'hi ha més d\'un, tria\'l a Càterings)' : '(encara no està creat)'}`);
              continue;
            }
            await A.a_cat_confirm(s, { catering: cats[0].id, treballador: wid, estat: 'confirmat' });
            out.canvis++;
            continue;
          }
          checkSlot(c, cfg);
          const k = { treballador: wid, dia: c.dia, torn: c.torn, lloc: c.lloc };
          if (c.va) {
            const cur = (await list('apunts', k))[0];
            const rec = { ...k, confirmat: true, hores: txt(c.hores, 20), ...(cur ? {} : { afegit_per: 'admin' }) };
            if (cur) await update(cur.id, rec);
            else await insert('apunts', rec);
          } else {
            await A.a_absencia_set(s, { ...k, on: true, motiu: c.motiu });
          }
          out.canvis++;
        } catch { /* dia o local no vàlid: es salta */ }
      }
    }
    return out;
  },

  /* ---- còpia de seguretat ---- */
  async a_backup() {
    const cols = ['config', 'treballadors', 'hores', 'caterings', 'disp_cat', 'disp_rest', 'serveis', 'apunts', 'absencies'];
    const out = { creat: new Date().toISOString() };
    for (const c of cols) out[c] = await list(c);
    return out;
  },
};

/* ================= DISPATCH ================= */
async function dispatch(body, req) {
  const { action, token, ...p } = body || {};
  if (action === 'login') return login(p, req);
  if (action === 'login_admin') return loginAdmin(p, req);

  const s = verify(token);
  if (!s) throw new HttpError(401, 'Sessió caducada. Torna a entrar.');

  if (typeof action === 'string' && action.startsWith('w_') && W[action]) {
    if (s.r !== 'w') throw new HttpError(403, 'No autoritzat.');
    const worker = await get(s.id);
    if (!worker || worker._col !== 'treballadors' || worker.actiu === false) throw new HttpError(401, 'Sessió caducada. Torna a entrar.');
    return W[action]({ ...s, worker }, p);
  }
  if (typeof action === 'string' && action.startsWith('a_') && A[action]) {
    if (s.r !== 'a') throw new HttpError(403, 'No autoritzat.');
    return A[action](s, p);
  }
  throw bad('Acció desconeguda.');
}

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ ok: false, error: 'Mètode no permès.' });
  try {
    const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : req.body || {};
    const data = await dispatch(body, req);
    res.status(200).json({ ok: true, data });
  } catch (e) {
    const status = e.status || 500;
    if (!e.expose) console.error(e);
    res.status(status).json({ ok: false, error: e.expose ? e.message : 'Error del servidor. Torna-ho a provar.' });
  }
}
