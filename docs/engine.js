/* Motore Dotturni: genera e controlla il turno mensile. Nessuna dipendenza; gira nel browser e in Node.
   Regola di fondo: un vincolo duro non viene mai violato. Se non c'è soluzione il posto resta scoperto e viene segnalato. */
(function (root) {
'use strict';
const HALF = ['M', 'P', 'N'];
const DEFAULT = {
  dottori: [  ],
  // indice = giorno della settimana, 0 domenica ... 6 sabato
  copertura: {
    M: { REP: [0,2,1,2,1,1,1], AMB: [0,3,2,3,2,3,0], SO: [0,0,3,0,4,0,0] },
    P: { REP: [0,1,1,1,1,1,1], AMB: [0,1,1,0,0,0,0], SO: [0,0,2,0,2,0,0] }
  },
  minutiGiorno: 380, /* 6 ore e 20 minuti */ minutiAssenza: 360, daySurgery: 'dentro', /* dentro = uno dei posti di sala del giovedì, extra = medico in più, no */ oreTurno: 6, oreNotte: 12, doppiMax: 2, doppiMaxSab: 1, recuperoMax: 12, sforoMax: 2, sforoBase: 'saldo', /* mese = ogni mese per conto suo, saldo = può prima pareggiare le ore in meno dei mesi precedenti */
  supporto: 2, solaSabato: true, scadenza: 15, assentiMax: 2, patrono: '', responsabile: '',
  competenze: {
    Fusion: null, ECDP: null, Urodinamica: null, Botulino: null, Transrettali: null, 'Day Surgery': null
  }
};
const DOTT = { ferie: 32, soppresse: 4, radio: 15 }; // giorni l'anno; il rischio radiologico lo chiede chi ne ha diritto, 0 per escluderlo
/* completa una configurazione salvata prima dell'arrivo di nuove voci */
const norma = c => { const x = { ...JSON.parse(JSON.stringify(DEFAULT)), ...JSON.parse(JSON.stringify(c || {})) }; x.competenze = { ...DEFAULT.competenze, ...x.competenze }; x.dottori = x.dottori.map(d => ({ ...DOTT, ...d })); return x; };
const KINDS = {
  F: { nome: 'Ferie', ore: 1, spiega: 'Giorni da lunedì a sabato, senza domeniche e festivi. Si scalano dalle ferie dell\'anno.' },
  FS: { nome: 'Festività soppresse', ore: 1, spiega: 'I 4 giorni l\'anno che si aggiungono alle ferie. Si contano come le ferie.' },
  RR: { nome: 'Rischio radiologico', ore: 1, spiega: 'Da chiedere solo se ne hai diritto: giorni consecutivi, sabati, domeniche e festivi compresi, da usare entro l\'anno.' },
  RC: { nome: 'Recupero da banca ore', ore: 0, spiega: 'Un giorno libero pagato con le ore già accumulate nella banca ore. Non tocca le ferie.' },
  CS: { nome: 'Congedo straordinario', ore: 1, spiega: 'Congedo riconosciuto dall\'azienda. Non si scala dalle ferie.' },
  ML: { nome: 'Altra assenza retribuita', ore: 1, spiega: 'Malattia, permesso retribuito, congresso autorizzato. Non si scala dalle ferie. Non serve scrivere il motivo.' },
  X: { nome: 'Indisponibilità', ore: 0, spiega: 'Quel giorno o quella fascia non puoi lavorare, ma le ore restano da fare in altri giorni.' },
  AS: { nome: 'Assente', ore: 1, nascosto: true, spiega: '' }, AR: { nome: 'Assente', ore: 0, nascosto: true, spiega: '' } // assenza di un collega: il motivo non si mostra
};
const ACT = { REP: 'Reparto', AMB: 'Ambulatorio', SO: 'Sala operatoria', SUP: 'Supporto', N: 'Notte' };
const HN = { M: 'mattina', P: 'pomeriggio', N: 'notte' };
const pad = n => String(n).padStart(2, '0');

function pasquetta(y) {
  const a = y % 19, b = y / 100 | 0, c = y % 100, d = b / 4 | 0, e = b % 4, f = (b + 8) / 25 | 0,
    g = (b - f + 1) / 3 | 0, h = (19 * a + b - d - g + 15) % 30, i = c / 4 | 0, k = c % 4,
    l = (32 + 2 * e + 2 * i - h - k) % 7, m = (a + 11 * h + 22 * l) / 451 | 0,
    mo = (h + l - 7 * m + 114) / 31 | 0, da = (h + l - 7 * m + 114) % 31 + 1;
  const t = new Date(Date.UTC(y, mo - 1, da + 1));
  return pad(t.getUTCMonth() + 1) + '-' + pad(t.getUTCDate());
}
function festivi(y, cfg) {
  const s = new Set(['01-01','01-06','04-25','05-01','06-02','08-15','11-01','12-08','12-25','12-26', pasquetta(y)]);
  if (y >= 2026) s.add('10-04'); // San Francesco, di nuovo festivo dal 2026
  if (/^\d\d-\d\d$/.test(cfg.patrono || '')) s.add(cfg.patrono);
  return s;
}
function giorni(ym, cfg) {
  const [y, m] = ym.split('-').map(Number), n = new Date(Date.UTC(y, m, 0)).getUTCDate(), f = festivi(y, cfg), out = [];
  let w = 0;
  for (let i = 0; i < n; i++) {
    const dow = new Date(Date.UTC(y, m - 1, i + 1)).getUTCDay();
    if (i && dow === 1) w++;
    out.push({ d: i + 1, dow, w, fest: dow === 0 || f.has(pad(m) + '-' + pad(i + 1)), iso: ym + '-' + pad(i + 1) });
  }
  return out;
}

/* giorni che una richiesta consuma, divisi per anno */
function conta(cfg, tipo, da, a) {
  const out = {}, F = {};
  for (let t = Date.parse(da); t <= Date.parse(a); t += 864e5) {
    const x = new Date(t), y = x.getUTCFullYear(), f = F[y] = F[y] || festivi(y, cfg);
    if (tipo === 'RR' || (x.getUTCDay() && !f.has(pad(x.getUTCMonth() + 1) + '-' + pad(x.getUTCDate())))) out[y] = (out[y] || 0) + 1;
  }
  return out;
}
const dovuteGiorno = (cfg, d) => (d.ore >= 38 ? cfg.minutiGiorno : d.ore * 10) / 60;

/* totale massimo di ore nel mese: le dovute più lo sforamento ammesso; sal = banca ore a inizio mese */
const tetto = (cfg, debito, sal) => debito + cfg.sforoMax - (cfg.sforoBase === 'saldo' ? Math.min(0, sal || 0) : 0);

/* input: {ym, cfg, notti:[{d,doc?}], sabatiSO:[d], sedute:[{d,h,tipo,act}], assenze:[{doc,da,a,tipo,h}], ctx} */
function posti(inp) {
  const cfg = inp.cfg, G = giorni(inp.ym, cfg), S = [];
  for (const g of G) {
    if (!g.fest) for (const h of ['M', 'P']) for (const act of ['REP', 'SO', 'AMB']) {
      let n = cfg.copertura[h][act][g.dow];
      if (act === 'SO' && h === 'M' && g.dow === 6 && (inp.sabatiSO || []).includes(g.d)) n++;
      const sed = act === 'REP' ? [] : (inp.sedute || []).filter(s => s.d === g.d && s.h === h && s.act === act);
      if (act === 'SO' && h === 'M' && g.dow === 4 && cfg.daySurgery && cfg.daySurgery !== 'no') { // in coda, così i posti già salvati non cambiano significato
        if (cfg.daySurgery === 'extra') { while (sed.length < n) sed.push({}); n++; }
        sed.push({ tipo: 'Day Surgery' });
      }
      n = Math.max(n, sed.length);
      for (let i = 0; i < n; i++) S.push({ id: `${g.d}-${h}-${act}-${i}`, d: g.d, h, act, tipo: sed[i] && sed[i].tipo || null });
    }
    if (!g.fest && g.dow !== 6) for (let i = 0; i < cfg.supporto; i++) S.push({ id: `${g.d}-M-SUP-${i}`, d: g.d, h: 'M', act: 'SUP', tipo: null });
  }
  for (const n of inp.notti || []) if (n.d <= G.length) S.push({ id: `${n.d}-N-N-0`, d: n.d, h: 'N', act: 'N', tipo: null, fisso: n.doc || null });
  return S;
}
function postiRep(inp) {
  const R = [];
  for (const g of giorni(inp.ym, inp.cfg)) for (const t of g.fest ? ['G', 'N'] : ['N']) for (const r of [1, 2])
    R.push({ id: `R${g.d}-${t}-${r}`, d: g.d, t, r, fest: g.fest });
  return R;
}
/* tipo di assenza di un medico in un certo giorno e fascia, o null */
function assenza(inp, doc, iso, h) {
  let r = null;
  for (const a of inp.assenze || []) if (a.doc === doc && a.da <= iso && iso <= a.a && (!a.h || !h || a.h === h)) {
    if (!a.h) return a.tipo;
    r = r || a.tipo;
  }
  return r;
}
function assenzaPiena(inp, doc, iso) {
  const a = (inp.assenze || []).find(a => a.doc === doc && a.da <= iso && iso <= a.a && !a.h);
  return a ? a.tipo : null;
}
function idoneo(cfg, dott, s) {
  if (s.act === 'N') return !!dott.notti;
  const l = s.tipo && cfg.competenze[s.tipo];
  return !l || !l.length || l.includes(dott.id);
}
function idoneoRep(dott, r) { return (r.t !== 'N' || dott.repNotte) && (r.r !== 1 || dott.prima); }

/* ore, debito, conteggi per medico */
function stat(inp, turni, rep) {
  const cfg = inp.cfg, G = giorni(inp.ym, cfg), S = posti(inp), lav = G.filter(g => !g.fest), out = {};
  let totW = 0;
  for (const d of cfg.dottori) {
    const o = out[d.id] = { lavorate: 0, assenze: 0, ore: 0, M: 0, P: 0, doppi: 0, sab: 0, notti: 0, REP: 0, AMB: 0, SO: 0, SUP: 0, sett: 0, r1: 0, r2: 0, rt: 0, rfest: 0 };
    let giust = 0, rc = 0; o.settimane = Array(G[G.length - 1].w + 1).fill(0);
    for (const g of lav) { const k = assenzaPiena(inp, d.id, g.iso); if (k && KINDS[k] && KINDS[k].ore) { giust++; o.settimane[g.w] += cfg.minutiAssenza / 60; } if (k === 'RC' || k === 'AR') { rc++; o.settimane[g.w] += dovuteGiorno(cfg, d); } }
    o.assenze = giust * cfg.minutiAssenza / 60; o.ferie = giust; o.recupero = rc * dovuteGiorno(cfg, d);
    o.debito = Math.round(lav.length * dovuteGiorno(cfg, d) * 60) / 60;
    o.peso = Math.max(0, (lav.length - giust - rc) / lav.length) * d.ore / 38; totW += o.peso;
  }
  const occ = {}, rw = {};
  for (const s of S) {
    const id = turni[s.id], o = out[id]; if (!o) continue;
    o[s.act === 'N' ? 'notti' : s.act]++;
    if (s.act === 'N') { o.lavorate += cfg.oreNotte; o.settimane[G[s.d - 1].w] += cfg.oreNotte; continue; }
    o.lavorate += cfg.oreTurno; o[s.h]++; o.settimane[G[s.d - 1].w] += cfg.oreTurno;
    const g = G[s.d - 1], k = id + s.d;
    if (occ[k]) o.doppi++; else if (g.dow === 6) o.sab++;
    occ[k] = 1;
    if (s.act === 'REP' && s.h === 'M' && s.id.endsWith('-0')) { const q = rw[g.w] = rw[g.w] || {}; q[id] = (q[id] || 0) + 1; }
  }
  for (const w in rw) { const t = Object.values(rw[w]).reduce((a, b) => a + b, 0); for (const id in rw[w]) out[id].sett += rw[w][id] / t; }
  const fs = {};
  for (const r of postiRep(inp)) {
    const id = rep[r.id], o = out[id]; if (!o) continue;
    if (r.t === 'N') { o['r' + r.r]++; o.rt++; }
    if (r.fest && !fs[id + r.d]) { fs[id + r.d] = 1; o.rfest++; }
  }
  for (const id in out) { const o = out[id]; o.sett = Math.round(o.sett * 100) / 100; o.ore = o.lavorate + o.assenze + o.recupero; o.saldo = Math.round((o.ore - o.debito) * 60) / 60; o.banca = o.saldo - o.recupero; o.peso /= totW || 1; }
  return out;
}
/* quote eque: quanto sarebbe toccato a ciascuno, dato presenza e idoneità */
const METR = ['P', 'sab', 'notti', 'SO', 'AMB', 'sett', 'doppi', 'r1', 'rt', 'rfest'];
function quote(inp, st) {
  const out = {};
  for (const d of inp.cfg.dottori) out[d.id] = {};
  for (const m of METR) {
    const el = inp.cfg.dottori.filter(d => m === 'notti' ? d.notti : m === 'r1' ? d.prima && d.repNotte : m === 'rt' ? d.repNotte : true);
    const pw = d => m[0] === 'r' || m === 'notti' ? st[d.id].peso * 38 / d.ore : st[d.id].peso;
    const T = inp.cfg.dottori.reduce((a, d) => a + st[d.id][m], 0), W = el.reduce((a, d) => a + pw(d), 0) || 1;
    for (const d of inp.cfg.dottori) out[d.id][m] = el.includes(d) ? T * pw(d) / W : 0;
  }
  return out;
}

/* Controllo indipendente dal generatore. lvl: err = regola violata, buco = posto scoperto, avv = da guardare */
function verifica(inp, turni, rep) {
  const cfg = inp.cfg, G = giorni(inp.ym, cfg), S = posti(inp), D = Object.fromEntries(cfg.dottori.map(d => [d.id, d])), out = [];
  const add = (lvl, d, testo, id) => out.push({ lvl, d, testo, id });
  const C = {}; // doc|giorno|fascia
  for (const s of S) {
    const id = turni[s.id]; if (!id) {
      if (s.act !== 'SUP') add('buco', s.d, `${ACT[s.act]}${s.tipo ? ' (' + s.tipo + ')' : ''} ${s.h === 'N' ? '' : HN[s.h]} senza medico`.replace('  ', ' '), s.id);
      continue;
    }
    const d = D[id]; if (!d) { add('err', s.d, 'Medico non più in elenco', s.id); continue; }
    const k = id + '|' + s.d + '|' + s.h;
    if (C[k]) add('err', s.d, `${d.nome} è in due posti la stessa ${HN[s.h]}`, s.id);
    C[k] = s;
    if (!idoneo(cfg, d, s)) add('err', s.d, `${d.nome} non può coprire ${s.tipo || ACT[s.act].toLowerCase()}`, s.id);
    const a = assenza(inp, id, G[s.d - 1].iso, s.h);
    if (a) add('err', s.d, `${d.nome} è assente (${KINDS[a].nome.toLowerCase()}) ma ha un turno`, s.id);
  }
  const has = (id, d, h) => C[id + '|' + d + '|' + h];
  const ctx = inp.ctx || {};
  for (const d of cfg.dottori) {
    const wk = {}, ws = {};
    for (const g of G) {
      const m = has(d.id, g.d, 'M'), p = has(d.id, g.d, 'P'), n = has(d.id, g.d, 'N');
      const smonto = g.d === 1 ? ctx.notte === d.id : has(d.id, g.d - 1, 'N');
      if (n && (m || p)) add('err', g.d, `${d.nome} ha notte e turno di giorno insieme`);
      if (smonto && (m || p || n)) add('err', g.d, `${d.nome} lavora nel giorno di smonto notte`);
      if (m && p) wk[g.w] = (wk[g.w] || 0) + 1;
      if (g.dow === 6 && (m || p)) ws[g.w] = 1;
    }
    for (const w in wk) {
      const n = wk[w] + (w === '0' && ctx.doppi && ctx.doppi[d.id] || 0), mx = ws[w] ? cfg.doppiMaxSab : cfg.doppiMax;
      if (n > mx) add('avv', G.find(g => g.w == w).d, `${d.nome}: ${n} giornate doppie nella settimana${ws[w] ? ' con il sabato' : ''} (massimo ${mx})`);
    }
  }
  for (const g of G) if (!g.fest && !(g.dow === 6 && cfg.solaSabato)) for (const h of ['M', 'P']) {
    const q = cfg.dottori.filter(d => has(d.id, g.d, h));
    if (q.length === 1 && !q[0].sola) add('err', g.d, `${q[0].nome} resterebbe in servizio senza colleghi (${HN[h]})`);
  }
  const st = stat(inp, turni, rep), sal = inp.saldi || {};
  for (const d of cfg.dottori) { // d = 0: riguarda tutto il mese
    const o = st[d.id], x = o.ore - tetto(cfg, o.debito, (sal[d.id] || { ore: d.saldo }).ore); if (x > .01) { const q = Math.round(x * 60), h = q / 60 | 0, r = q % 60; add('err', 0, `${d.nome}: ${h}${r ? 'h' + pad(r) : h === 1 ? ' ora' : ' ore'} oltre il massimo del mese`); }
  }
  const RR = {};
  for (const r of postiRep(inp)) {
    const id = rep[r.id], d = D[id], lab = `${r.r === 1 ? 'Prima' : 'Seconda'} reperibilità ${r.t === 'G' ? 'diurna' : 'notturna'}`;
    if (!d) { add('buco', r.d, lab + ' senza medico', r.id); continue; }
    if (r.t === 'N' && !d.repNotte) add('err', r.d, `${d.nome} non può fare la ${lab.toLowerCase()}`, r.id);
    else if (!idoneoRep(d, r)) add('avv', r.d, `${d.nome} in ${lab.toLowerCase()}: ammesso solo come eccezione`, r.id);
    if (RR[id + r.d + r.t]) add('err', r.d, `${d.nome} è prima e seconda reperibilità insieme`, r.id);
    RR[id + r.d + r.t] = 1;
    if (repBloccata(inp, turni, d.id, r, G)) add('err', r.d, `${d.nome} è reperibile ma assente, di notte o in smonto`, r.id);
  }
  return out.sort((a, b) => a.d - b.d);
}
function repBloccata(inp, turni, id, r, G) {
  const iso = G[r.d - 1].iso;
  if (assenzaPiena(inp, id, iso)) return true;
  if (r.t === 'N' ? assenza(inp, id, iso, 'N') : assenza(inp, id, iso, 'M') || assenza(inp, id, iso, 'P')) return true;
  if (turni[`${r.d}-N-N-0`] === id) return true;
  return r.d > 1 ? turni[`${r.d - 1}-N-N-0`] === id : (inp.ctx || {}).notte === id;
}
/* ciò che il mese successivo deve sapere di questo */
function contesto(inp, turni) {
  const G = giorni(inp.ym, inp.cfg), last = G[G.length - 1], c = { notte: turni[`${last.d}-N-N-0`] || null, doppi: {}, reparto: null };
  if (last.dow !== 0) for (const g of G) if (g.w === last.w) {
    c.reparto = turni[`${g.d}-M-REP-0`] || c.reparto;
    const seen = {};
    for (const s of posti(inp)) if (s.d === g.d && s.h !== 'N' && turni[s.id]) { const id = turni[s.id]; if (seen[id]) c.doppi[id] = (c.doppi[id] || 0) + 1; seen[id] = 1; }
  }
  return c;
}
function rng(a) { return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

/* blocchi: {postoId: medicoId|null} fissati a mano. storico: {medico:{metrica: scarto accumulato, ore: saldo}} */
async function genera(inp, opt = {}) {
  const cfg = inp.cfg, docs = cfg.dottori, n = docs.length, G = giorni(inp.ym, cfg), D = G.length, S = posti(inp), nS = S.length;
  const rnd = rng(opt.seme || Date.now()), bl = opt.blocchi || {}, st = opt.storico || {}, ctx = inp.ctx || {}, idx = Object.fromEntries(docs.map((d, i) => [d.id, i]));
  const HI = { M: 0, P: 1, N: 2 };
  const blocked = docs.map(d => { const b = new Uint8Array(D * 3); G.forEach((g, i) => HALF.forEach((h, j) => { if (assenza(inp, d.id, g.iso, h)) b[i * 3 + j] = 1; })); if (ctx.notte === d.id) b[0] = b[1] = b[2] = 1; return b; });
  const el = S.map(s => docs.map(d => idoneo(cfg, d, s) && !blocked[idx[d.id]][(s.d - 1) * 3 + HI[s.h]]));
  const cell = S.map(s => (s.d - 1) * 3 + HI[s.h]);
  const A = new Int8Array(nS).fill(-1), grid = docs.map(() => new Int16Array(D * 3).fill(-1)), fixed = new Uint8Array(nS);
  const PEN = S.map(s => s.act === 'N' ? 3000 : s.act === 'REP' ? 2000 : s.act === 'SO' ? 600 : s.act === 'AMB' ? (s.tipo ? 260 : 150) : 0);
  function can(d, s) {
    if (!el[s][d]) return false;
    const c = cell[s], q = grid[d], h = c % 3, b = c - h;
    if (q[c] >= 0) return false;
    if (h === 2) return q[b] < 0 && q[b + 1] < 0 && !(b + 3 < D * 3 && (q[b + 3] >= 0 || q[b + 4] >= 0 || q[b + 5] >= 0)) && !(b && q[b - 1] >= 0);
    return q[b + 2] < 0 && !(b && q[b - 1] >= 0);
  }
  const put = (s, d) => { A[s] = d; if (d >= 0) grid[d][cell[s]] = s; }, clr = s => { if (A[s] >= 0) grid[A[s]][cell[s]] = -1; A[s] = -1; };
  // fissati: chi non rispetta i vincoli duri viene lasciato libero e segnalato
  const scartati = [];
  S.forEach((s, i) => {
    const has = s.id in bl, v = has ? bl[s.id] : s.fisso;
    if (has && v === null) { fixed[i] = 1; return; }
    if (v && idx[v] !== undefined) { if (can(idx[v], i)) { put(i, idx[v]); fixed[i] = 1; } else scartati.push(s.id); }
  });
  // quote
  const s0 = stat(inp, {}, {}), cnt = f => S.filter(f).length, vuoto = {};
  docs.forEach(d => vuoto[d.id] = s0[d.id]);
  const nW = G[D - 1].w + 1, nSab = new Set(S.filter(s => G[s.d - 1].dow === 6 && s.h !== 'N').map(s => s.id)).size;
  const tot = { P: cnt(s => s.h === 'P'), sab: nSab, notti: cnt(s => s.act === 'N'), SO: cnt(s => s.act === 'SO'), AMB: cnt(s => s.act === 'AMB'), sett: new Set(S.filter(s => s.act === 'REP').map(s => G[s.d - 1].w)).size, doppi: 0 };
  const wN = docs.reduce((a, d) => a + (d.notti ? s0[d.id].peso : 0), 0) || 1;
  const T = docs.map(d => { const w = s0[d.id].peso, h = st[d.id] || {}, t = {}; for (const m in tot) { const z = m === 'notti' ? (d.notti ? tot[m] * w / wN : 0) : tot[m] * w; t[m] = z - Math.max(-6, Math.min(6, h[m] || 0)); } return t; });
  const cap = docs.map(d => { const o = s0[d.id]; return tetto(cfg, o.debito, (st[d.id] || {}).ore ?? d.saldo) - o.assenze - o.recupero; }); // tetto di ore di turno: non si supera
  const target = docs.map(d => { const o = s0[d.id], sal = (st[d.id] || {}).ore ?? d.saldo ?? 0; return Math.max(0, Math.min(cap[docs.indexOf(d)], o.debito - o.assenze - o.recupero - Math.max(-cfg.recuperoMax, Math.min(0, sal)))); }); // il credito resta in banca ore finché il medico non lo chiede; il debito si recupera
  const actN = S.map(s => ({ REP: 0, AMB: 1, SO: 2, SUP: 3, N: 4 })[s.act]);
  const wkM = G.map(g => g.w), dowA = G.map(g => g.dow), leaveH = docs.map(d => { const a = new Float32Array(nW); G.forEach(g => { const k = assenzaPiena(inp, d.id, g.iso); if (!g.fest && k) a[g.w] += k === 'RC' ? dovuteGiorno(cfg, d) : KINDS[k].ore ? cfg.minutiAssenza / 60 : 0; }); return a; });
  // ore dovute settimana per settimana: guida, non vincolo; comanda il totale del mese
  const rif = docs.map(d => { const a = new Float32Array(nW); G.forEach(g => { if (!g.fest) a[g.w] += dovuteGiorno(cfg, d); }); return a; });
  const wh = new Float64Array(nW), wd = new Int8Array(nW), wsat = new Int8Array(nW);
  function docCost(d) {
    const q = grid[d], t = T[d]; let h = 0, P = 0, sab = 0, N = 0, SO = 0, AMB = 0, dbl = 0, sup = 0, c = 0;
    for (let w = 0; w < nW; w++) { wh[w] = leaveH[d][w]; wd[w] = 0; wsat[w] = 0; }
    if (ctx.doppi) wd[0] = ctx.doppi[docs[d].id] || 0;
    for (let i = 0; i < D; i++) {
      const a = q[i * 3], b = q[i * 3 + 1], w = wkM[i];
      if (q[i * 3 + 2] >= 0) { N++; h += cfg.oreNotte; wh[w] += cfg.oreNotte; }
      if (a >= 0) { h += cfg.oreTurno; wh[w] += cfg.oreTurno; const k = actN[a]; if (k === 1) AMB++; else if (k === 2) SO++; else if (k === 3) sup++; }
      if (b >= 0) { P++; h += cfg.oreTurno; wh[w] += cfg.oreTurno; const k = actN[b]; if (k === 1) AMB++; else if (k === 2) SO++; }
      if (a >= 0 && b >= 0) { dbl++; wd[w]++; if (dowA[i] === 6) c += 40; }
      if (dowA[i] === 6 && (a >= 0 || b >= 0)) { sab++; wsat[w] = 1; }
    }
    for (let w = 0; w < nW; w++) { const m = wsat[w] ? cfg.doppiMaxSab : cfg.doppiMax; if (wd[w] > m) c += 300 * (wd[w] - m); const ex = wh[w] - rif[d][w] - 4.1; if (ex > 0) c += 2 * ex + .25 * ex * ex; }
    const e = h - target[d];
    c += e > 0 ? 4 * e + .6 * e * e : -e + .3 * e * e;
    if (h > cap[d] + .01) c += 4000 + 2000 * (h - cap[d]);
    const sq = (x, y) => (x - y) * (x - y);
    return c + 3 * sq(P, t.P) + 10 * sq(sab, t.sab) + 60 * sq(N, t.notti) + 1.5 * sq(SO, t.SO) + sq(AMB, t.AMB) + 1.5 * dbl + .4 * dbl * dbl + 2 * sup;
  }
  const wardW = Array.from({ length: nW }, () => []);
  S.forEach((s, i) => { if (s.act === 'REP' && s.h === 'M' && s.id.endsWith('-0')) wardW[G[s.d - 1].w].push(i); });
  function wardCost() { // stesso medico in reparto tutta la settimana, settimane a rotazione
    let c = 0; const k = new Float64Array(n);
    for (let w = 0; w < nW; w++) {
      const q = wardW[w]; if (!q.length) continue;
      const m = {}; let best = 0, dist = 0;
      if (w === 0 && ctx.reparto && idx[ctx.reparto] !== undefined) { m[idx[ctx.reparto]] = 2; best = 2; dist = 1; }
      for (const i of q) if (A[i] >= 0) { if (!m[A[i]]) dist++; m[A[i]] = (m[A[i]] || 0) + 1; if (m[A[i]] > best) best = m[A[i]]; k[A[i]] += 1 / q.length; }
      c += 40 * (q.length + (w === 0 && ctx.reparto ? 2 : 0) - best) + 50 * Math.max(0, dist - 1);
    }
    for (let d = 0; d < n; d++) c += 35 * (k[d] - T[d].sett) ** 2;
    return c;
  }
  const solo = docs.map(d => !d.sola);
  function aloneCost(c) { // chi non può stare senza colleghi
    const i = (c / 3) | 0; if (c % 3 === 2 || (dowA[i] === 6 && cfg.solaSabato)) return 0;
    let k = 0, w = -1; for (let d = 0; d < n; d++) if (grid[d][c] >= 0) { k++; w = d; }
    return k === 1 && solo[w] ? 5000 : 0;
  }
  const free = []; for (let i = 0; i < nS; i++) if (!fixed[i]) free.push(i);
  const byCell = {}; free.forEach(i => (byCell[cell[i]] = byCell[cell[i]] || []).push(i));
  const freeW = wardW.map(q => q.filter(i => !fixed[i]));
  const init = Int8Array.from(A);
  let best = null, bestC = Infinity;
  const runs = opt.giri || 4, iters = opt.passi || 350000;
  let tick = Date.now();
  for (let r = 0; r < runs && free.length; r++) {
    for (let i = 0; i < nS; i++) clr(i); for (let i = 0; i < nS; i++) if (init[i] >= 0) put(i, init[i]);
    const order = free.slice().sort((a, b) => PEN[b] - PEN[a] || rnd() - .5);
    for (const i of order) if (PEN[i]) { const c = []; for (let d = 0; d < n; d++) if (can(d, i)) c.push(d); if (c.length) put(i, c[rnd() * c.length | 0]); }
    const DC = docs.map((_, d) => docCost(d)); let WC = wardCost(), AC = 0, UC = 0;
    for (let c = 0; c < D * 3; c++) AC += aloneCost(c);
    for (let i = 0; i < nS; i++) if (A[i] < 0) UC += PEN[i];
    let cost = DC.reduce((a, b) => a + b, 0) + WC + AC + UC;
    for (let it = 0; it < iters; it++) {
      if ((it & 4095) === 0 && Date.now() - tick > 40) { opt.avanza && opt.avanza((r + it / iters) / runs); await new Promise(f => setTimeout(f)); tick = Date.now(); }
      const temp = 120 * Math.pow(.004, it / iters);
      const ch = []; // [posto, nuovo medico]
      const u = rnd();
      if (u < .06) {
        const q = freeW[rnd() * nW | 0]; if (!q.length) continue;
        const d = rnd() * n | 0;
        for (const i of q) { if (A[i] === d || !el[i][d]) continue; const o = grid[d][cell[i]]; if (o >= 0) { if (fixed[o]) continue; ch.push([o, A[i] >= 0 && el[o][A[i]] ? A[i] : -1]); } ch.push([i, d]); }
      } else if (u < .55) {
        const i = free[rnd() * free.length | 0], v = rnd() * (n + 1) | 0, d = v === n ? -1 : v; if (d === A[i]) continue;
        if (d >= 0) { if (!el[i][d]) continue; const o = grid[d][cell[i]]; if (o >= 0) { if (fixed[o]) continue; ch.push([o, A[i] >= 0 && el[o][A[i]] ? A[i] : -1]); } }
        ch.push([i, d]);
      } else {
        const i = free[rnd() * free.length | 0], j = free[rnd() * free.length | 0], a = A[i], b = A[j];
        if (a === b || (a >= 0 && !el[j][a]) || (b >= 0 && !el[i][b])) continue;
        ch.push([i, b], [j, a]);
      }
      if (!ch.length) continue;
      const old = ch.map(c => A[c[0]]); let dm = 0, dU = 0, a0 = 0, ward = false;
      const cells = new Set();
      for (const c of ch) { const s = c[0]; cells.add(cell[s]); if (A[s] >= 0) dm |= 1 << A[s]; else dU -= PEN[s]; if (c[1] >= 0) dm |= 1 << c[1]; else dU += PEN[s]; if (actN[s] === 0 && cell[s] % 3 === 0) ward = true; }
      for (const c of cells) a0 += aloneCost(c);
      for (const c of ch) clr(c[0]);
      let ok = true;
      for (const c of ch) { if (c[1] >= 0) { if (!can(c[1], c[0])) { ok = false; break; } put(c[0], c[1]); } }
      let delta = 0, nd = null, nw = WC;
      if (ok) {
        nd = []; for (let d = 0; d < n; d++) if (dm >> d & 1) { const x = docCost(d); nd.push([d, x]); delta += x - DC[d]; }
        if (ward) { nw = wardCost(); delta += nw - WC; }
        for (const c of cells) delta += aloneCost(c); delta += dU - a0;
        ok = delta <= 0 || rnd() < Math.exp(-delta / temp);
      }
      if (!ok) { for (const c of ch) clr(c[0]); ch.forEach((c, k) => put(c[0], old[k])); continue; }
      for (const [d, x] of nd) DC[d] = x; WC = nw; cost += delta;
      if (cost < bestC - 1e-6) { bestC = cost; best = Int8Array.from(A); }
    }
  }
  if (best) { for (let i = 0; i < nS; i++) clr(i); for (let i = 0; i < nS; i++) if (best[i] >= 0) put(i, best[i]); }
  // rete di sicurezza: se resta una specializzanda da sola, il suo posto diventa scoperto
  for (let c = 0; c < D * 3; c++) if (aloneCost(c)) for (let d = 0; d < n; d++) { const s = grid[d][c]; if (s >= 0 && !fixed[s]) clr(s); }
  const turni = {}; S.forEach((s, i) => { if (A[i] >= 0) turni[s.id] = docs[A[i]].id; });
  const rep = generaRep(inp, turni, { rnd, blocchi: bl, storico: st, s0 });
  opt.avanza && opt.avanza(1);
  return { turni, rep, costo: Math.round(bestC), scartati };
}
function generaRep(inp, turni, o) {
  const cfg = inp.cfg, docs = cfg.dottori, n = docs.length, R = postiRep(inp), G = giorni(inp.ym, cfg), { rnd } = o;
  const ok = R.map(r => docs.map(d => idoneoRep(d, r) && !repBloccata(inp, turni, d.id, r, G)));
  const at = {}; R.forEach((r, i) => at[r.id] = i);
  const mate = R.map(r => at[`R${r.d}-${r.t}-${3 - r.r}`]), twin = R.map(r => r.fest ? at[`R${r.d}-${r.t === 'G' ? 'N' : 'G'}-${r.r}`] : -1);
  const A = new Int8Array(R.length).fill(-1), fx = new Uint8Array(R.length), idx = Object.fromEntries(docs.map((d, i) => [d.id, i]));
  R.forEach((r, i) => { if (r.id in o.blocchi) { const v = o.blocchi[r.id]; if (v === null) fx[i] = 1; else if (ok[i][idx[v]] || docs[idx[v]] && idoneoRep(docs[idx[v]], { t: r.t, r: 2 }) && !repBloccata(inp, turni, v, r, G)) { // la prima reperibilità vietata si può forzare a mano
      A[i] = idx[v]; fx[i] = 1; } } });
  const free = R.map((_, i) => i).filter(i => !fx[i]);
  const pres = docs.map(d => o.s0[d.id].peso * 38 / d.ore), sm = f => docs.reduce((a, d, i) => a + (f(d) ? pres[i] : 0), 0) || 1;
  const nN = R.filter(r => r.t === 'N').length, nF = G.filter(g => g.fest).length * 2, q = f => sm(f);
  const cl = x => Math.max(-6, Math.min(6, x || 0));
  const T = docs.map((d, i) => { const h = o.storico[d.id] || {}; return { tot: d.repNotte ? nN * pres[i] / q(d => d.repNotte) - cl(h.rt) : 0, r1: d.repNotte && d.prima ? nN / 2 * pres[i] / q(d => d.repNotte && d.prima) - cl(h.r1) : 0, f: nF * pres[i] / q(() => true) - cl(h.rfest) }; });
  const D = G.length;
  function cost(d) {
    let a = 0, b = 0, f = 0, c = 0, last = -9, run = 0; const day = new Int8Array(D + 1), fd = new Int8Array(D + 1);
    for (let i = 0; i < R.length; i++) if (A[i] === d) { const r = R[i]; day[r.d] = 1; if (r.t === 'N') { a++; if (r.r === 1) b++; } if (r.fest) fd[r.d] = 1; if (r.fest && twin[i] >= 0 && A[twin[i]] !== d) c += 4; }
    for (let k = 1; k <= D; k++) { if (fd[k]) f++; if (day[k]) { run++; if (run > 1) c += 3 * (run - 1); last = k; } else run = 0; }
    return c + 4 * (a - T[d].tot) ** 2 + 4 * (b - T[d].r1) ** 2 + 8 * (f - T[d].f) ** 2;
  }
  let best = null, bc = Infinity;
  for (const i of free) { const c = docs.map((_, d) => d).filter(d => ok[i][d] && A[mate[i]] !== d); if (c.length) A[i] = c[rnd() * c.length | 0]; }
  const DC = docs.map((_, d) => cost(d)); let tot = DC.reduce((a, b) => a + b, 0) + 1000 * free.filter(i => A[i] < 0).length;
  const N = 120000;
  for (let it = 0; it < N && free.length; it++) {
    const t = 30 * Math.pow(.01, it / N), i = free[rnd() * free.length | 0], a = A[i]; let ch;
    if (rnd() < .5) { const d = rnd() * n | 0; if (d === a || !ok[i][d]) continue; ch = [[i, d]]; if (rnd() < .4 && twin[i] >= 0 && !fx[twin[i]] && ok[twin[i]][d]) ch.push([twin[i], d]); }
    else { const j = rnd() < .3 && !fx[mate[i]] ? mate[i] : free[rnd() * free.length | 0], b = A[j]; if (a === b || a < 0 || b < 0 || !ok[i][b] || !ok[j][a]) continue; ch = [[i, b], [j, a]]; }
    const old = ch.map(c => A[c[0]]), ds = new Set(); let u = 0;
    ch.forEach((c, k) => { if (old[k] < 0) u -= 1000; else ds.add(old[k]); ds.add(c[1]); });
    ch.forEach(c => A[c[0]] = c[1]);
    let good = ch.every(c => A[mate[c[0]]] !== A[c[0]]), dl = u, nd = [];
    if (good) { for (const d of ds) { const x = cost(d); nd.push([d, x]); dl += x - DC[d]; } good = dl <= 0 || rnd() < Math.exp(-dl / t); }
    if (!good) { ch.forEach((c, k) => A[c[0]] = old[k]); continue; }
    nd.forEach(([d, x]) => DC[d] = x); tot += dl; if (tot < bc - 1e-6) { bc = tot; best = Int8Array.from(A); }
  }
  const out = {}, B = best || A; R.forEach((r, i) => { if (B[i] >= 0) out[r.id] = docs[B[i]].id; });
  return out;
}
root.Turni = { DEFAULT, norma, conta, dovuteGiorno, tetto, KINDS, ACT, HN, METR, giorni, posti, postiRep, assenza, assenzaPiena, idoneo, idoneoRep, repBloccata, stat, quote, verifica, contesto, genera, pad };
if (typeof module !== 'undefined') module.exports = root.Turni;
})(typeof window !== 'undefined' ? window : globalThis);
