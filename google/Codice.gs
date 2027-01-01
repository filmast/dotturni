var globale = this;
(function(root) {
  "use strict";
  const HALF = ["M", "P", "N"];
  const DEFAULT = {
    dottori: [],
    // indice = giorno della settimana, 0 domenica ... 6 sabato
    copertura: {
      M: { REP: [0, 2, 1, 2, 1, 1, 1], AMB: [0, 3, 2, 3, 2, 3, 0], SO: [0, 0, 3, 0, 4, 0, 0] },
      P: { REP: [0, 1, 1, 1, 1, 1, 1], AMB: [0, 1, 1, 0, 0, 0, 0], SO: [0, 0, 2, 0, 2, 0, 0] }
    },
    minutiGiorno: 380,
    /* 6 ore e 20 minuti */
    minutiAssenza: 360,
    daySurgery: "dentro",
    /* dentro = uno dei posti di sala del giovedì, extra = medico in più, no */
    oreTurno: 6,
    oreNotte: 12,
    doppiMax: 2,
    doppiMaxSab: 1,
    recuperoMax: 12,
    sforoMax: 2,
    sforoBase: "saldo",
    /* mese = ogni mese per conto suo, saldo = può prima pareggiare le ore in meno dei mesi precedenti */
    supporto: 2,
    solaSabato: true,
    scadenza: 15,
    assentiMax: 2,
    patrono: "",
    responsabile: "",
    competenze: {
      Fusion: null,
      ECDP: null,
      Urodinamica: null,
      Botulino: null,
      Transrettali: null,
      "Day Surgery": null
    }
  };
  const DOTT = { ferie: 32, soppresse: 4, radio: 15 };
  const norma = (c) => {
    const x = { ...JSON.parse(JSON.stringify(DEFAULT)), ...JSON.parse(JSON.stringify(c || {})) };
    x.competenze = { ...DEFAULT.competenze, ...x.competenze };
    x.dottori = x.dottori.map((d) => ({ ...DOTT, ...d }));
    return x;
  };
  const KINDS = {
    F: { nome: "Ferie", ore: 1, spiega: "Giorni da lunedì a sabato, senza domeniche e festivi. Si scalano dalle ferie dell'anno." },
    FS: { nome: "Festività soppresse", ore: 1, spiega: "I 4 giorni l'anno che si aggiungono alle ferie. Si contano come le ferie." },
    RR: { nome: "Rischio radiologico", ore: 1, spiega: "Da chiedere solo se ne hai diritto: giorni consecutivi, sabati, domeniche e festivi compresi, da usare entro l'anno." },
    RC: { nome: "Recupero da banca ore", ore: 0, spiega: "Un giorno libero pagato con le ore già accumulate nella banca ore. Non tocca le ferie." },
    CS: { nome: "Congedo straordinario", ore: 1, spiega: "Congedo riconosciuto dall'azienda. Non si scala dalle ferie." },
    ML: { nome: "Altra assenza retribuita", ore: 1, spiega: "Malattia, permesso retribuito, congresso autorizzato. Non si scala dalle ferie. Non serve scrivere il motivo." },
    X: { nome: "Indisponibilità", ore: 0, spiega: "Quel giorno o quella fascia non puoi lavorare, ma le ore restano da fare in altri giorni." },
    AS: { nome: "Assente", ore: 1, nascosto: true, spiega: "" },
    AR: { nome: "Assente", ore: 0, nascosto: true, spiega: "" }
    // assenza di un collega: il motivo non si mostra
  };
  const ACT = { REP: "Reparto", AMB: "Ambulatorio", SO: "Sala operatoria", SUP: "Supporto", N: "Notte" };
  const HN = { M: "mattina", P: "pomeriggio", N: "notte" };
  const pad = (n) => String(n).padStart(2, "0");
  function pasquetta(y) {
    const a = y % 19, b = y / 100 | 0, c = y % 100, d = b / 4 | 0, e = b % 4, f = (b + 8) / 25 | 0, g = (b - f + 1) / 3 | 0, h = (19 * a + b - d - g + 15) % 30, i = c / 4 | 0, k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = (a + 11 * h + 22 * l) / 451 | 0, mo = (h + l - 7 * m + 114) / 31 | 0, da = (h + l - 7 * m + 114) % 31 + 1;
    const t = new Date(Date.UTC(y, mo - 1, da + 1));
    return pad(t.getUTCMonth() + 1) + "-" + pad(t.getUTCDate());
  }
  function festivi(y, cfg) {
    const s = /* @__PURE__ */ new Set(["01-01", "01-06", "04-25", "05-01", "06-02", "08-15", "11-01", "12-08", "12-25", "12-26", pasquetta(y)]);
    if (y >= 2026) s.add("10-04");
    if (/^\d\d-\d\d$/.test(cfg.patrono || "")) s.add(cfg.patrono);
    return s;
  }
  function giorni(ym, cfg) {
    const [y, m] = ym.split("-").map(Number), n = new Date(Date.UTC(y, m, 0)).getUTCDate(), f = festivi(y, cfg), out = [];
    let w = 0;
    for (let i = 0; i < n; i++) {
      const dow = new Date(Date.UTC(y, m - 1, i + 1)).getUTCDay();
      if (i && dow === 1) w++;
      out.push({ d: i + 1, dow, w, fest: dow === 0 || f.has(pad(m) + "-" + pad(i + 1)), iso: ym + "-" + pad(i + 1) });
    }
    return out;
  }
  function conta(cfg, tipo, da, a) {
    const out = {}, F = {};
    for (let t = Date.parse(da); t <= Date.parse(a); t += 864e5) {
      const x = new Date(t), y = x.getUTCFullYear(), f = F[y] = F[y] || festivi(y, cfg);
      if (tipo === "RR" || x.getUTCDay() && !f.has(pad(x.getUTCMonth() + 1) + "-" + pad(x.getUTCDate()))) out[y] = (out[y] || 0) + 1;
    }
    return out;
  }
  const dovuteGiorno = (cfg, d) => (d.ore >= 38 ? cfg.minutiGiorno : d.ore * 10) / 60;
  const tetto = (cfg, debito, sal) => debito + cfg.sforoMax - (cfg.sforoBase === "saldo" ? Math.min(0, sal || 0) : 0);
  function posti(inp) {
    const cfg = inp.cfg, G = giorni(inp.ym, cfg), S = [];
    for (const g of G) {
      if (!g.fest) for (const h of ["M", "P"]) for (const act of ["REP", "SO", "AMB"]) {
        let n = cfg.copertura[h][act][g.dow];
        if (act === "SO" && h === "M" && g.dow === 6 && (inp.sabatiSO || []).includes(g.d)) n++;
        const sed = act === "REP" ? [] : (inp.sedute || []).filter((s) => s.d === g.d && s.h === h && s.act === act);
        if (act === "SO" && h === "M" && g.dow === 4 && cfg.daySurgery && cfg.daySurgery !== "no") {
          if (cfg.daySurgery === "extra") {
            while (sed.length < n) sed.push({});
            n++;
          }
          sed.push({ tipo: "Day Surgery" });
        }
        n = Math.max(n, sed.length);
        for (let i = 0; i < n; i++) S.push({ id: `${g.d}-${h}-${act}-${i}`, d: g.d, h, act, tipo: sed[i] && sed[i].tipo || null });
      }
      if (!g.fest && g.dow !== 6) for (let i = 0; i < cfg.supporto; i++) S.push({ id: `${g.d}-M-SUP-${i}`, d: g.d, h: "M", act: "SUP", tipo: null });
    }
    for (const n of inp.notti || []) if (n.d <= G.length) S.push({ id: `${n.d}-N-N-0`, d: n.d, h: "N", act: "N", tipo: null, fisso: n.doc || null });
    return S;
  }
  function postiRep(inp) {
    const R = [];
    for (const g of giorni(inp.ym, inp.cfg)) for (const t of g.fest ? ["G", "N"] : ["N"]) for (const r of [1, 2])
      R.push({ id: `R${g.d}-${t}-${r}`, d: g.d, t, r, fest: g.fest });
    return R;
  }
  function assenza(inp, doc, iso, h) {
    let r = null;
    for (const a of inp.assenze || []) if (a.doc === doc && a.da <= iso && iso <= a.a && (!a.h || !h || a.h === h)) {
      if (!a.h) return a.tipo;
      r = r || a.tipo;
    }
    return r;
  }
  function assenzaPiena(inp, doc, iso) {
    const a = (inp.assenze || []).find((a2) => a2.doc === doc && a2.da <= iso && iso <= a2.a && !a2.h);
    return a ? a.tipo : null;
  }
  function idoneo(cfg, dott, s) {
    if (s.act === "N") return !!dott.notti;
    const l = s.tipo && cfg.competenze[s.tipo];
    return !l || !l.length || l.includes(dott.id);
  }
  function idoneoRep(dott, r) {
    return (r.t !== "N" || dott.repNotte) && (r.r !== 1 || dott.prima);
  }
  function stat(inp, turni, rep) {
    const cfg = inp.cfg, G = giorni(inp.ym, cfg), S = posti(inp), lav = G.filter((g) => !g.fest), out = {};
    let totW = 0;
    for (const d of cfg.dottori) {
      const o = out[d.id] = { lavorate: 0, assenze: 0, ore: 0, M: 0, P: 0, doppi: 0, sab: 0, notti: 0, REP: 0, AMB: 0, SO: 0, SUP: 0, sett: 0, r1: 0, r2: 0, rt: 0, rfest: 0 };
      let giust = 0, rc = 0;
      o.settimane = Array(G[G.length - 1].w + 1).fill(0);
      for (const g of lav) {
        const k = assenzaPiena(inp, d.id, g.iso);
        if (k && KINDS[k] && KINDS[k].ore) {
          giust++;
          o.settimane[g.w] += cfg.minutiAssenza / 60;
        }
        if (k === "RC" || k === "AR") {
          rc++;
          o.settimane[g.w] += dovuteGiorno(cfg, d);
        }
      }
      o.assenze = giust * cfg.minutiAssenza / 60;
      o.ferie = giust;
      o.recupero = rc * dovuteGiorno(cfg, d);
      o.debito = Math.round(lav.length * dovuteGiorno(cfg, d) * 60) / 60;
      o.peso = Math.max(0, (lav.length - giust - rc) / lav.length) * d.ore / 38;
      totW += o.peso;
    }
    const occ = {}, rw = {};
    for (const s of S) {
      const id = turni[s.id], o = out[id];
      if (!o) continue;
      o[s.act === "N" ? "notti" : s.act]++;
      if (s.act === "N") {
        o.lavorate += cfg.oreNotte;
        o.settimane[G[s.d - 1].w] += cfg.oreNotte;
        continue;
      }
      o.lavorate += cfg.oreTurno;
      o[s.h]++;
      o.settimane[G[s.d - 1].w] += cfg.oreTurno;
      const g = G[s.d - 1], k = id + s.d;
      if (occ[k]) o.doppi++;
      else if (g.dow === 6) o.sab++;
      occ[k] = 1;
      if (s.act === "REP" && s.h === "M" && s.id.endsWith("-0")) {
        const q = rw[g.w] = rw[g.w] || {};
        q[id] = (q[id] || 0) + 1;
      }
    }
    for (const w in rw) {
      const t = Object.values(rw[w]).reduce((a, b) => a + b, 0);
      for (const id in rw[w]) out[id].sett += rw[w][id] / t;
    }
    const fs = {};
    for (const r of postiRep(inp)) {
      const id = rep[r.id], o = out[id];
      if (!o) continue;
      if (r.t === "N") {
        o["r" + r.r]++;
        o.rt++;
      }
      if (r.fest && !fs[id + r.d]) {
        fs[id + r.d] = 1;
        o.rfest++;
      }
    }
    for (const id in out) {
      const o = out[id];
      o.sett = Math.round(o.sett * 100) / 100;
      o.ore = o.lavorate + o.assenze + o.recupero;
      o.saldo = Math.round((o.ore - o.debito) * 60) / 60;
      o.banca = o.saldo - o.recupero;
      o.peso /= totW || 1;
    }
    return out;
  }
  const METR = ["P", "sab", "notti", "SO", "AMB", "sett", "doppi", "r1", "rt", "rfest"];
  function quote(inp, st) {
    const out = {};
    for (const d of inp.cfg.dottori) out[d.id] = {};
    for (const m of METR) {
      const el = inp.cfg.dottori.filter((d) => m === "notti" ? d.notti : m === "r1" ? d.prima && d.repNotte : m === "rt" ? d.repNotte : true);
      const pw = (d) => m[0] === "r" || m === "notti" ? st[d.id].peso * 38 / d.ore : st[d.id].peso;
      const T = inp.cfg.dottori.reduce((a, d) => a + st[d.id][m], 0), W = el.reduce((a, d) => a + pw(d), 0) || 1;
      for (const d of inp.cfg.dottori) out[d.id][m] = el.includes(d) ? T * pw(d) / W : 0;
    }
    return out;
  }
  function verifica(inp, turni, rep) {
    const cfg = inp.cfg, G = giorni(inp.ym, cfg), S = posti(inp), D = Object.fromEntries(cfg.dottori.map((d) => [d.id, d])), out = [];
    const add = (lvl, d, testo, id) => out.push({ lvl, d, testo, id });
    const C = {};
    for (const s of S) {
      const id = turni[s.id];
      if (!id) {
        if (s.act !== "SUP") add("buco", s.d, `${ACT[s.act]}${s.tipo ? " (" + s.tipo + ")" : ""} ${s.h === "N" ? "" : HN[s.h]} senza medico`.replace("  ", " "), s.id);
        continue;
      }
      const d = D[id];
      if (!d) {
        add("err", s.d, "Medico non più in elenco", s.id);
        continue;
      }
      const k = id + "|" + s.d + "|" + s.h;
      if (C[k]) add("err", s.d, `${d.nome} è in due posti la stessa ${HN[s.h]}`, s.id);
      C[k] = s;
      if (!idoneo(cfg, d, s)) add("err", s.d, `${d.nome} non può coprire ${s.tipo || ACT[s.act].toLowerCase()}`, s.id);
      const a = assenza(inp, id, G[s.d - 1].iso, s.h);
      if (a) add("err", s.d, `${d.nome} è assente (${KINDS[a].nome.toLowerCase()}) ma ha un turno`, s.id);
    }
    const has = (id, d, h) => C[id + "|" + d + "|" + h];
    const ctx = inp.ctx || {};
    for (const d of cfg.dottori) {
      const wk = {}, ws = {};
      for (const g of G) {
        const m = has(d.id, g.d, "M"), p = has(d.id, g.d, "P"), n = has(d.id, g.d, "N");
        const smonto = g.d === 1 ? ctx.notte === d.id : has(d.id, g.d - 1, "N");
        if (n && (m || p)) add("err", g.d, `${d.nome} ha notte e turno di giorno insieme`);
        if (smonto && (m || p || n)) add("err", g.d, `${d.nome} lavora nel giorno di smonto notte`);
        if (m && p) wk[g.w] = (wk[g.w] || 0) + 1;
        if (g.dow === 6 && (m || p)) ws[g.w] = 1;
      }
      for (const w in wk) {
        const n = wk[w] + (w === "0" && ctx.doppi && ctx.doppi[d.id] || 0), mx = ws[w] ? cfg.doppiMaxSab : cfg.doppiMax;
        if (n > mx) add("avv", G.find((g) => g.w == w).d, `${d.nome}: ${n} giornate doppie nella settimana${ws[w] ? " con il sabato" : ""} (massimo ${mx})`);
      }
    }
    for (const g of G) if (!g.fest && !(g.dow === 6 && cfg.solaSabato)) for (const h of ["M", "P"]) {
      const q = cfg.dottori.filter((d) => has(d.id, g.d, h));
      if (q.length === 1 && !q[0].sola) add("err", g.d, `${q[0].nome} resterebbe in servizio senza colleghi (${HN[h]})`);
    }
    const st = stat(inp, turni, rep), sal = inp.saldi || {};
    for (const d of cfg.dottori) {
      const o = st[d.id], x = o.ore - tetto(cfg, o.debito, (sal[d.id] || { ore: d.saldo }).ore);
      if (x > 0.01) {
        const q = Math.round(x * 60), h = q / 60 | 0, r = q % 60;
        add("err", 0, `${d.nome}: ${h}${r ? "h" + pad(r) : h === 1 ? " ora" : " ore"} oltre il massimo del mese`);
      }
    }
    const RR = {};
    for (const r of postiRep(inp)) {
      const id = rep[r.id], d = D[id], lab = `${r.r === 1 ? "Prima" : "Seconda"} reperibilità ${r.t === "G" ? "diurna" : "notturna"}`;
      if (!d) {
        add("buco", r.d, lab + " senza medico", r.id);
        continue;
      }
      if (r.t === "N" && !d.repNotte) add("err", r.d, `${d.nome} non può fare la ${lab.toLowerCase()}`, r.id);
      else if (!idoneoRep(d, r)) add("avv", r.d, `${d.nome} in ${lab.toLowerCase()}: ammesso solo come eccezione`, r.id);
      if (RR[id + r.d + r.t]) add("err", r.d, `${d.nome} è prima e seconda reperibilità insieme`, r.id);
      RR[id + r.d + r.t] = 1;
      if (repBloccata(inp, turni, d.id, r, G)) add("err", r.d, `${d.nome} è reperibile ma assente, di notte o in smonto`, r.id);
    }
    return out.sort((a, b) => a.d - b.d);
  }
  function repBloccata(inp, turni, id, r, G) {
    const iso = G[r.d - 1].iso;
    if (assenzaPiena(inp, id, iso)) return true;
    if (r.t === "N" ? assenza(inp, id, iso, "N") : assenza(inp, id, iso, "M") || assenza(inp, id, iso, "P")) return true;
    if (turni[`${r.d}-N-N-0`] === id) return true;
    return r.d > 1 ? turni[`${r.d - 1}-N-N-0`] === id : (inp.ctx || {}).notte === id;
  }
  function contesto(inp, turni) {
    const G = giorni(inp.ym, inp.cfg), last = G[G.length - 1], c = { notte: turni[`${last.d}-N-N-0`] || null, doppi: {}, reparto: null };
    if (last.dow !== 0) {
      for (const g of G) if (g.w === last.w) {
        c.reparto = turni[`${g.d}-M-REP-0`] || c.reparto;
        const seen = {};
        for (const s of posti(inp)) if (s.d === g.d && s.h !== "N" && turni[s.id]) {
          const id = turni[s.id];
          if (seen[id]) c.doppi[id] = (c.doppi[id] || 0) + 1;
          seen[id] = 1;
        }
      }
    }
    return c;
  }
  function rng(a) {
    return () => {
      a |= 0;
      a = a + 1831565813 | 0;
      let t = Math.imul(a ^ a >>> 15, 1 | a);
      t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
  }
  async function genera(inp, opt = {}) {
    const cfg = inp.cfg, docs = cfg.dottori, n = docs.length, G = giorni(inp.ym, cfg), D = G.length, S = posti(inp), nS = S.length;
    const rnd = rng(opt.seme || Date.now()), bl = opt.blocchi || {}, st = opt.storico || {}, ctx = inp.ctx || {}, idx = Object.fromEntries(docs.map((d, i) => [d.id, i]));
    const HI = { M: 0, P: 1, N: 2 };
    const blocked = docs.map((d) => {
      const b = new Uint8Array(D * 3);
      G.forEach((g, i) => HALF.forEach((h, j) => {
        if (assenza(inp, d.id, g.iso, h)) b[i * 3 + j] = 1;
      }));
      if (ctx.notte === d.id) b[0] = b[1] = b[2] = 1;
      return b;
    });
    const el = S.map((s) => docs.map((d) => idoneo(cfg, d, s) && !blocked[idx[d.id]][(s.d - 1) * 3 + HI[s.h]]));
    const cell = S.map((s) => (s.d - 1) * 3 + HI[s.h]);
    const A = new Int8Array(nS).fill(-1), grid = docs.map(() => new Int16Array(D * 3).fill(-1)), fixed = new Uint8Array(nS);
    const PEN = S.map((s) => s.act === "N" ? 3e3 : s.act === "REP" ? 2e3 : s.act === "SO" ? 600 : s.act === "AMB" ? s.tipo ? 260 : 150 : 0);
    function can(d, s) {
      if (!el[s][d]) return false;
      const c = cell[s], q = grid[d], h = c % 3, b = c - h;
      if (q[c] >= 0) return false;
      if (h === 2) return q[b] < 0 && q[b + 1] < 0 && !(b + 3 < D * 3 && (q[b + 3] >= 0 || q[b + 4] >= 0 || q[b + 5] >= 0)) && !(b && q[b - 1] >= 0);
      return q[b + 2] < 0 && !(b && q[b - 1] >= 0);
    }
    const put = (s, d) => {
      A[s] = d;
      if (d >= 0) grid[d][cell[s]] = s;
    }, clr = (s) => {
      if (A[s] >= 0) grid[A[s]][cell[s]] = -1;
      A[s] = -1;
    };
    const scartati = [];
    S.forEach((s, i) => {
      const has = s.id in bl, v = has ? bl[s.id] : s.fisso;
      if (has && v === null) {
        fixed[i] = 1;
        return;
      }
      if (v && idx[v] !== void 0) {
        if (can(idx[v], i)) {
          put(i, idx[v]);
          fixed[i] = 1;
        } else scartati.push(s.id);
      }
    });
    const s0 = stat(inp, {}, {}), cnt = (f) => S.filter(f).length, vuoto = {};
    docs.forEach((d) => vuoto[d.id] = s0[d.id]);
    const nW = G[D - 1].w + 1, nSab = new Set(S.filter((s) => G[s.d - 1].dow === 6 && s.h !== "N").map((s) => s.id)).size;
    const tot = { P: cnt((s) => s.h === "P"), sab: nSab, notti: cnt((s) => s.act === "N"), SO: cnt((s) => s.act === "SO"), AMB: cnt((s) => s.act === "AMB"), sett: new Set(S.filter((s) => s.act === "REP").map((s) => G[s.d - 1].w)).size, doppi: 0 };
    const wN = docs.reduce((a, d) => a + (d.notti ? s0[d.id].peso : 0), 0) || 1;
    const T = docs.map((d) => {
      const w = s0[d.id].peso, h = st[d.id] || {}, t = {};
      for (const m in tot) {
        const z = m === "notti" ? d.notti ? tot[m] * w / wN : 0 : tot[m] * w;
        t[m] = z - Math.max(-6, Math.min(6, h[m] || 0));
      }
      return t;
    });
    const cap = docs.map((d) => {
      var _a;
      const o = s0[d.id];
      return tetto(cfg, o.debito, (_a = (st[d.id] || {}).ore) != null ? _a : d.saldo) - o.assenze - o.recupero;
    });
    const target = docs.map((d) => {
      var _a, _b;
      const o = s0[d.id], sal = (_b = (_a = (st[d.id] || {}).ore) != null ? _a : d.saldo) != null ? _b : 0;
      return Math.max(0, Math.min(cap[docs.indexOf(d)], o.debito - o.assenze - o.recupero - Math.max(-cfg.recuperoMax, Math.min(0, sal))));
    });
    const actN = S.map((s) => ({ REP: 0, AMB: 1, SO: 2, SUP: 3, N: 4 })[s.act]);
    const wkM = G.map((g) => g.w), dowA = G.map((g) => g.dow), leaveH = docs.map((d) => {
      const a = new Float32Array(nW);
      G.forEach((g) => {
        const k = assenzaPiena(inp, d.id, g.iso);
        if (!g.fest && k) a[g.w] += k === "RC" ? dovuteGiorno(cfg, d) : KINDS[k].ore ? cfg.minutiAssenza / 60 : 0;
      });
      return a;
    });
    const rif = docs.map((d) => {
      const a = new Float32Array(nW);
      G.forEach((g) => {
        if (!g.fest) a[g.w] += dovuteGiorno(cfg, d);
      });
      return a;
    });
    const wh = new Float64Array(nW), wd = new Int8Array(nW), wsat = new Int8Array(nW);
    function docCost(d) {
      const q = grid[d], t = T[d];
      let h = 0, P = 0, sab = 0, N = 0, SO = 0, AMB = 0, dbl = 0, sup = 0, c = 0;
      for (let w = 0; w < nW; w++) {
        wh[w] = leaveH[d][w];
        wd[w] = 0;
        wsat[w] = 0;
      }
      if (ctx.doppi) wd[0] = ctx.doppi[docs[d].id] || 0;
      for (let i = 0; i < D; i++) {
        const a = q[i * 3], b = q[i * 3 + 1], w = wkM[i];
        if (q[i * 3 + 2] >= 0) {
          N++;
          h += cfg.oreNotte;
          wh[w] += cfg.oreNotte;
        }
        if (a >= 0) {
          h += cfg.oreTurno;
          wh[w] += cfg.oreTurno;
          const k = actN[a];
          if (k === 1) AMB++;
          else if (k === 2) SO++;
          else if (k === 3) sup++;
        }
        if (b >= 0) {
          P++;
          h += cfg.oreTurno;
          wh[w] += cfg.oreTurno;
          const k = actN[b];
          if (k === 1) AMB++;
          else if (k === 2) SO++;
        }
        if (a >= 0 && b >= 0) {
          dbl++;
          wd[w]++;
          if (dowA[i] === 6) c += 40;
        }
        if (dowA[i] === 6 && (a >= 0 || b >= 0)) {
          sab++;
          wsat[w] = 1;
        }
      }
      for (let w = 0; w < nW; w++) {
        const m = wsat[w] ? cfg.doppiMaxSab : cfg.doppiMax;
        if (wd[w] > m) c += 300 * (wd[w] - m);
        const ex = wh[w] - rif[d][w] - 4.1;
        if (ex > 0) c += 2 * ex + 0.25 * ex * ex;
      }
      const e = h - target[d];
      c += e > 0 ? 4 * e + 0.6 * e * e : -e + 0.3 * e * e;
      if (h > cap[d] + 0.01) c += 4e3 + 2e3 * (h - cap[d]);
      const sq = (x, y) => (x - y) * (x - y);
      return c + 3 * sq(P, t.P) + 10 * sq(sab, t.sab) + 60 * sq(N, t.notti) + 1.5 * sq(SO, t.SO) + sq(AMB, t.AMB) + 1.5 * dbl + 0.4 * dbl * dbl + 2 * sup;
    }
    const wardW = Array.from({ length: nW }, () => []);
    S.forEach((s, i) => {
      if (s.act === "REP" && s.h === "M" && s.id.endsWith("-0")) wardW[G[s.d - 1].w].push(i);
    });
    function wardCost() {
      let c = 0;
      const k = new Float64Array(n);
      for (let w = 0; w < nW; w++) {
        const q = wardW[w];
        if (!q.length) continue;
        const m = {};
        let best2 = 0, dist = 0;
        if (w === 0 && ctx.reparto && idx[ctx.reparto] !== void 0) {
          m[idx[ctx.reparto]] = 2;
          best2 = 2;
          dist = 1;
        }
        for (const i of q) if (A[i] >= 0) {
          if (!m[A[i]]) dist++;
          m[A[i]] = (m[A[i]] || 0) + 1;
          if (m[A[i]] > best2) best2 = m[A[i]];
          k[A[i]] += 1 / q.length;
        }
        c += 40 * (q.length + (w === 0 && ctx.reparto ? 2 : 0) - best2) + 50 * Math.max(0, dist - 1);
      }
      for (let d = 0; d < n; d++) c += 35 * (k[d] - T[d].sett) ** 2;
      return c;
    }
    const solo = docs.map((d) => !d.sola);
    function aloneCost(c) {
      const i = c / 3 | 0;
      if (c % 3 === 2 || dowA[i] === 6 && cfg.solaSabato) return 0;
      let k = 0, w = -1;
      for (let d = 0; d < n; d++) if (grid[d][c] >= 0) {
        k++;
        w = d;
      }
      return k === 1 && solo[w] ? 5e3 : 0;
    }
    const free = [];
    for (let i = 0; i < nS; i++) if (!fixed[i]) free.push(i);
    const byCell = {};
    free.forEach((i) => (byCell[cell[i]] = byCell[cell[i]] || []).push(i));
    const freeW = wardW.map((q) => q.filter((i) => !fixed[i]));
    const init = Int8Array.from(A);
    let best = null, bestC = Infinity;
    const runs = opt.giri || 4, iters = opt.passi || 35e4;
    let tick = Date.now();
    for (let r = 0; r < runs && free.length; r++) {
      for (let i = 0; i < nS; i++) clr(i);
      for (let i = 0; i < nS; i++) if (init[i] >= 0) put(i, init[i]);
      const order = free.slice().sort((a, b) => PEN[b] - PEN[a] || rnd() - 0.5);
      for (const i of order) if (PEN[i]) {
        const c = [];
        for (let d = 0; d < n; d++) if (can(d, i)) c.push(d);
        if (c.length) put(i, c[rnd() * c.length | 0]);
      }
      const DC = docs.map((_, d) => docCost(d));
      let WC = wardCost(), AC = 0, UC = 0;
      for (let c = 0; c < D * 3; c++) AC += aloneCost(c);
      for (let i = 0; i < nS; i++) if (A[i] < 0) UC += PEN[i];
      let cost = DC.reduce((a, b) => a + b, 0) + WC + AC + UC;
      for (let it = 0; it < iters; it++) {
        if ((it & 4095) === 0 && Date.now() - tick > 40) {
          opt.avanza && opt.avanza((r + it / iters) / runs);
          await new Promise((f) => setTimeout(f));
          tick = Date.now();
        }
        const temp = 120 * Math.pow(4e-3, it / iters);
        const ch = [];
        const u = rnd();
        if (u < 0.06) {
          const q = freeW[rnd() * nW | 0];
          if (!q.length) continue;
          const d = rnd() * n | 0;
          for (const i of q) {
            if (A[i] === d || !el[i][d]) continue;
            const o = grid[d][cell[i]];
            if (o >= 0) {
              if (fixed[o]) continue;
              ch.push([o, A[i] >= 0 && el[o][A[i]] ? A[i] : -1]);
            }
            ch.push([i, d]);
          }
        } else if (u < 0.55) {
          const i = free[rnd() * free.length | 0], v = rnd() * (n + 1) | 0, d = v === n ? -1 : v;
          if (d === A[i]) continue;
          if (d >= 0) {
            if (!el[i][d]) continue;
            const o = grid[d][cell[i]];
            if (o >= 0) {
              if (fixed[o]) continue;
              ch.push([o, A[i] >= 0 && el[o][A[i]] ? A[i] : -1]);
            }
          }
          ch.push([i, d]);
        } else {
          const i = free[rnd() * free.length | 0], j = free[rnd() * free.length | 0], a = A[i], b = A[j];
          if (a === b || a >= 0 && !el[j][a] || b >= 0 && !el[i][b]) continue;
          ch.push([i, b], [j, a]);
        }
        if (!ch.length) continue;
        const old = ch.map((c) => A[c[0]]);
        let dm = 0, dU = 0, a0 = 0, ward = false;
        const cells = /* @__PURE__ */ new Set();
        for (const c of ch) {
          const s = c[0];
          cells.add(cell[s]);
          if (A[s] >= 0) dm |= 1 << A[s];
          else dU -= PEN[s];
          if (c[1] >= 0) dm |= 1 << c[1];
          else dU += PEN[s];
          if (actN[s] === 0 && cell[s] % 3 === 0) ward = true;
        }
        for (const c of cells) a0 += aloneCost(c);
        for (const c of ch) clr(c[0]);
        let ok = true;
        for (const c of ch) {
          if (c[1] >= 0) {
            if (!can(c[1], c[0])) {
              ok = false;
              break;
            }
            put(c[0], c[1]);
          }
        }
        let delta = 0, nd = null, nw = WC;
        if (ok) {
          nd = [];
          for (let d = 0; d < n; d++) if (dm >> d & 1) {
            const x = docCost(d);
            nd.push([d, x]);
            delta += x - DC[d];
          }
          if (ward) {
            nw = wardCost();
            delta += nw - WC;
          }
          for (const c of cells) delta += aloneCost(c);
          delta += dU - a0;
          ok = delta <= 0 || rnd() < Math.exp(-delta / temp);
        }
        if (!ok) {
          for (const c of ch) clr(c[0]);
          ch.forEach((c, k) => put(c[0], old[k]));
          continue;
        }
        for (const [d, x] of nd) DC[d] = x;
        WC = nw;
        cost += delta;
        if (cost < bestC - 1e-6) {
          bestC = cost;
          best = Int8Array.from(A);
        }
      }
    }
    if (best) {
      for (let i = 0; i < nS; i++) clr(i);
      for (let i = 0; i < nS; i++) if (best[i] >= 0) put(i, best[i]);
    }
    for (let c = 0; c < D * 3; c++) if (aloneCost(c)) for (let d = 0; d < n; d++) {
      const s = grid[d][c];
      if (s >= 0 && !fixed[s]) clr(s);
    }
    const turni = {};
    S.forEach((s, i) => {
      if (A[i] >= 0) turni[s.id] = docs[A[i]].id;
    });
    const rep = generaRep(inp, turni, { rnd, blocchi: bl, storico: st, s0 });
    opt.avanza && opt.avanza(1);
    return { turni, rep, costo: Math.round(bestC), scartati };
  }
  function generaRep(inp, turni, o) {
    const cfg = inp.cfg, docs = cfg.dottori, n = docs.length, R = postiRep(inp), G = giorni(inp.ym, cfg), { rnd } = o;
    const ok = R.map((r) => docs.map((d) => idoneoRep(d, r) && !repBloccata(inp, turni, d.id, r, G)));
    const at = {};
    R.forEach((r, i) => at[r.id] = i);
    const mate = R.map((r) => at[`R${r.d}-${r.t}-${3 - r.r}`]), twin = R.map((r) => r.fest ? at[`R${r.d}-${r.t === "G" ? "N" : "G"}-${r.r}`] : -1);
    const A = new Int8Array(R.length).fill(-1), fx = new Uint8Array(R.length), idx = Object.fromEntries(docs.map((d, i) => [d.id, i]));
    R.forEach((r, i) => {
      if (r.id in o.blocchi) {
        const v = o.blocchi[r.id];
        if (v === null) fx[i] = 1;
        else if (ok[i][idx[v]] || docs[idx[v]] && idoneoRep(docs[idx[v]], { t: r.t, r: 2 }) && !repBloccata(inp, turni, v, r, G)) {
          A[i] = idx[v];
          fx[i] = 1;
        }
      }
    });
    const free = R.map((_, i) => i).filter((i) => !fx[i]);
    const pres = docs.map((d) => o.s0[d.id].peso * 38 / d.ore), sm = (f) => docs.reduce((a, d, i) => a + (f(d) ? pres[i] : 0), 0) || 1;
    const nN = R.filter((r) => r.t === "N").length, nF = G.filter((g) => g.fest).length * 2, q = (f) => sm(f);
    const cl = (x) => Math.max(-6, Math.min(6, x || 0));
    const T = docs.map((d, i) => {
      const h = o.storico[d.id] || {};
      return { tot: d.repNotte ? nN * pres[i] / q((d2) => d2.repNotte) - cl(h.rt) : 0, r1: d.repNotte && d.prima ? nN / 2 * pres[i] / q((d2) => d2.repNotte && d2.prima) - cl(h.r1) : 0, f: nF * pres[i] / q(() => true) - cl(h.rfest) };
    });
    const D = G.length;
    function cost(d) {
      let a = 0, b = 0, f = 0, c = 0, last = -9, run = 0;
      const day = new Int8Array(D + 1), fd = new Int8Array(D + 1);
      for (let i = 0; i < R.length; i++) if (A[i] === d) {
        const r = R[i];
        day[r.d] = 1;
        if (r.t === "N") {
          a++;
          if (r.r === 1) b++;
        }
        if (r.fest) fd[r.d] = 1;
        if (r.fest && twin[i] >= 0 && A[twin[i]] !== d) c += 4;
      }
      for (let k = 1; k <= D; k++) {
        if (fd[k]) f++;
        if (day[k]) {
          run++;
          if (run > 1) c += 3 * (run - 1);
          last = k;
        } else run = 0;
      }
      return c + 4 * (a - T[d].tot) ** 2 + 4 * (b - T[d].r1) ** 2 + 8 * (f - T[d].f) ** 2;
    }
    let best = null, bc = Infinity;
    for (const i of free) {
      const c = docs.map((_, d) => d).filter((d) => ok[i][d] && A[mate[i]] !== d);
      if (c.length) A[i] = c[rnd() * c.length | 0];
    }
    const DC = docs.map((_, d) => cost(d));
    let tot = DC.reduce((a, b) => a + b, 0) + 1e3 * free.filter((i) => A[i] < 0).length;
    const N = 12e4;
    for (let it = 0; it < N && free.length; it++) {
      const t = 30 * Math.pow(0.01, it / N), i = free[rnd() * free.length | 0], a = A[i];
      let ch;
      if (rnd() < 0.5) {
        const d = rnd() * n | 0;
        if (d === a || !ok[i][d]) continue;
        ch = [[i, d]];
        if (rnd() < 0.4 && twin[i] >= 0 && !fx[twin[i]] && ok[twin[i]][d]) ch.push([twin[i], d]);
      } else {
        const j = rnd() < 0.3 && !fx[mate[i]] ? mate[i] : free[rnd() * free.length | 0], b = A[j];
        if (a === b || a < 0 || b < 0 || !ok[i][b] || !ok[j][a]) continue;
        ch = [[i, b], [j, a]];
      }
      const old = ch.map((c) => A[c[0]]), ds = /* @__PURE__ */ new Set();
      let u = 0;
      ch.forEach((c, k) => {
        if (old[k] < 0) u -= 1e3;
        else ds.add(old[k]);
        ds.add(c[1]);
      });
      ch.forEach((c) => A[c[0]] = c[1]);
      let good = ch.every((c) => A[mate[c[0]]] !== A[c[0]]), dl = u, nd = [];
      if (good) {
        for (const d of ds) {
          const x = cost(d);
          nd.push([d, x]);
          dl += x - DC[d];
        }
        good = dl <= 0 || rnd() < Math.exp(-dl / t);
      }
      if (!good) {
        ch.forEach((c, k) => A[c[0]] = old[k]);
        continue;
      }
      nd.forEach(([d, x]) => DC[d] = x);
      tot += dl;
      if (tot < bc - 1e-6) {
        bc = tot;
        best = Int8Array.from(A);
      }
    }
    const out = {}, B = best || A;
    R.forEach((r, i) => {
      if (B[i] >= 0) out[r.id] = docs[B[i]].id;
    });
    return out;
  }
  root.Turni = { DEFAULT, norma, conta, dovuteGiorno, tetto, KINDS, ACT, HN, METR, giorni, posti, postiRep, assenza, assenzaPiena, idoneo, idoneoRep, repBloccata, stat, quote, verifica, contesto, genera, pad };
  if (typeof module !== "undefined") module.exports = root.Turni;
})(typeof window !== "undefined" ? window : globale);
(function(root) {
  "use strict";
  const T = root.Turni || require("./engine.js");
  const MESI = ["gennaio", "febbraio", "marzo", "aprile", "maggio", "giugno", "luglio", "agosto", "settembre", "ottobre", "novembre", "dicembre"], GG = ["dom", "lun", "mar", "mer", "gio", "ven", "sab"];
  const COLL2 = ["config", "mesi", "assenze", "cambi", "avvisi", "profili"];
  class Rifiuto2 extends Error {
  }
  const ha = (o, k) => Object.prototype.hasOwnProperty.call(o || {}, k);
  const no = (m) => {
    throw new Rifiuto2(m);
  };
  const clone = (o) => JSON.parse(JSON.stringify(o));
  const piu = (ym, n) => {
    const [y, m] = ym.split("-").map(Number), d = new Date(Date.UTC(y, m - 1 + n, 1));
    return d.getUTCFullYear() + "-" + T.pad(d.getUTCMonth() + 1);
  };
  const nomeMese = (ym) => MESI[+ym.slice(5) - 1] + " " + ym.slice(0, 4);
  const dataIt = (iso) => {
    const [y, m, d] = iso.split("-").map(Number);
    return GG[new Date(Date.UTC(y, m - 1, d)).getUTCDay()] + " " + d + " " + MESI[m - 1].slice(0, 3);
  };
  const uid2 = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 9);
  const hm = (v) => {
    const m = Math.round(Math.abs(v) * 60), h = m / 60 | 0, r = m % 60;
    return h + (r ? "h" + T.pad(r) : "");
  }, ho = (v) => hm(v) + (Math.round(v * 60) % 60 ? "" : " ore"), shm = (v) => (Math.round(v * 60) > 0 ? "+" : Math.round(v * 60) < 0 ? "−" : "") + hm(v);
  const spettanza = { F: "ferie", FS: "soppresse", RR: "radio" };
  const DATA = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/, MESE = /^\d{4}-(0[1-9]|1[0-2])$/;
  const dataVera = (s) => typeof s === "string" && DATA.test(s) && !isNaN(Date.parse(s)) && new Date(Date.parse(s)).toISOString().slice(0, 10) === s;
  const testo = (v, max, nome) => {
    v = String(v != null ? v : "").trim().replace(/\s+/g, " ");
    if (v.length > max) no(`${nome}: massimo ${max} caratteri.`);
    return v;
  };
  const VUOTO = () => ({ stato: "vuoto", notti: [], sabatiSO: [], sedute: [], turni: {}, rep: {}, blocchi: {} });
  const oggiRoma = () => new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Rome" }).format(/* @__PURE__ */ new Date());
  function Logica2(leggi, oggi = oggiRoma) {
    const cfg = () => T.norma(leggi().config.main);
    const tutti = () => {
      const c = cfg();
      return c.dottori.concat(c.usciti || []);
    };
    const nome = (id) => (tutti().find((d) => d.id === id) || { nome: id }).nome;
    const admin = () => {
      const c = cfg();
      return (c.amministratori || [c.responsabile]).filter((id) => c.dottori.some((d) => d.id === id));
    }, capo = (id) => !!id && admin().includes(id);
    const mese = (m) => leggi().mesi[m] || VUOTO();
    const assOk = () => Object.values(leggi().assenze).filter((a) => a.stato !== "attesa" && a.stato !== "no");
    const cfgMese = (x) => {
      if (x.stato !== "pubblicato" || !x.cfg) return cfg();
      const c = T.norma(x.cfg), N = Object.fromEntries(tutti().map((d) => [d.id, d.nome]));
      for (const d of c.dottori) d.nome = N[d.id] || d.nome;
      return c;
    };
    function input(m) {
      const x = mese(m), p = leggi().mesi[piu(m, -1)];
      const i = { ym: m, cfg: cfgMese(x), notti: x.notti || [], sabatiSO: x.sabatiSO || [], sedute: x.sedute || [], assenze: assOk().map((a) => ({ ...a, h: a.h || "" })), ctx: {} };
      if (p && p.turni && Object.keys(p.turni).length) i.ctx = T.contesto({ ...i, ym: piu(m, -1), cfg: p.cfg ? T.norma(p.cfg) : i.cfg, notti: p.notti || [], sabatiSO: p.sabatiSO || [], sedute: p.sedute || [] }, p.turni);
      let sal;
      Object.defineProperty(i, "saldi", { enumerable: true, get: () => sal = sal || storico(m) });
      return i;
    }
    function storico(m) {
      const st = {};
      for (const d of tutti()) st[d.id] = { ore: +d.saldo || 0 };
      for (const k of Object.keys(leggi().mesi).sort()) if (k < m && mese(k).stato === "pubblicato") {
        const i = input(k), x = mese(k), s = T.stat(i, x.turni, x.rep), q = T.quote(i, s);
        for (const id in s) {
          const a = st[id];
          if (!a) continue;
          a.ore += s[id].banca;
          for (const z of T.METR) a[z] = (a[z] || 0) + s[id][z] - q[id][z];
        }
      }
      return st;
    }
    const usati = (doc, tipo, y) => Object.values(leggi().assenze).filter((a) => a.doc === doc && a.tipo === tipo && a.stato !== "no").reduce((n, a) => n + (T.conta(cfg(), tipo, a.da, a.a)[y] || 0), 0);
    function banca(doc) {
      const c = cfg(), d = c.dottori.find((z) => z.id === doc);
      if (!d) return 0;
      let n = 0;
      for (const a of Object.values(leggi().assenze)) if (a.doc === doc && a.tipo === "RC" && a.stato !== "no") for (let t = Date.parse(a.da); t <= Date.parse(a.a); t += 864e5) {
        const iso = new Date(t).toISOString().slice(0, 10);
        if (mese(iso.slice(0, 7)).stato !== "pubblicato" && Object.keys(T.conta(c, "RC", iso, iso)).length) n++;
      }
      return storico("9999-99")[doc].ore - n * T.dovuteGiorno(c, d);
    }
    const err = (m) => {
      const x = mese(m);
      return T.verifica(input(m), x.turni || {}, x.rep || {});
    };
    function vaglia(a) {
      const c = cfg(), d = c.dottori.find((z) => z.id === a.doc), k = T.KINDS[a.tipo], out = { testo: k ? k.spiega : "", no: "", ok: [] };
      if (!d || !k || k.nascosto || !["", "M", "P", "N"].includes(a.h || "")) return { ...out, no: "Richiesta non valida." };
      if (!dataVera(a.da) || !dataVera(a.a) || a.a < a.da) return { ...out, no: "Controlla le date: la fine viene prima dell'inizio." };
      if ((Date.parse(a.a) - Date.parse(a.da)) / 864e5 > 366) return { ...out, no: "Il periodo è troppo lungo." };
      if (a.h && a.tipo !== "X") return { ...out, no: "Mattina, pomeriggio o notte si possono scegliere solo per l'indisponibilità." };
      if (Object.values(leggi().assenze).some((z) => z.doc === a.doc && z.stato !== "no" && !z.h && !a.h && z.da <= a.a && a.da <= z.a)) return { ...out, no: "C'è già un'assenza in questi giorni." };
      const q = T.conta(c, a.tipo, a.da, a.a), tot = Object.values(q).reduce((x, y) => x + y, 0);
      if (spettanza[a.tipo]) {
        const n = d[spettanza[a.tipo]];
        if (!n) return { ...out, no: `Per ${d.nome} non risultano giorni di ${k.nome.toLowerCase()}. Un amministratore può inserirli in Regole.` };
        if (!tot) return { ...out, no: "In queste date ci sono solo domeniche o festivi: non serve chiedere ferie." };
        if (a.tipo === "RR" && tot !== n) return { ...out, no: `Vanno presi tutti insieme: ${n} giorni consecutivi. Qui sono ${tot}.` };
        for (const y in q) {
          const r = n - usati(a.doc, a.tipo, y);
          if (q[y] > r) return { ...out, no: `Nel ${y} restano ${r} giorni su ${n}: ne stai chiedendo ${q[y]}.` };
        }
        out.testo += ` Questa richiesta vale ${tot} ${tot > 1 ? "giorni" : "giorno"}. Dopo ne restano ${Object.keys(q).map((y) => `${n - usati(a.doc, a.tipo, y) - q[y]} su ${n} nel ${y}`).join(" e ")}.`;
      } else if (a.tipo === "RC") {
        if (!tot) return { ...out, no: "In queste date non si lavora: non serve un recupero." };
        const o = tot * T.dovuteGiorno(c, d), b = banca(a.doc);
        out.testo += ` Servono ${ho(o)}, in banca ore ce ne sono ${shm(b)}.`;
        if (b + 1e-6 < o) out.ok.push("banca ore non sufficiente");
      }
      const lim = piu(a.da.slice(0, 7), -1) + "-" + T.pad(c.scadenza);
      if (oggi() > lim) out.ok.push("oltre il termine");
      if (!a.h) for (let t = Date.parse(a.da); t <= Date.parse(a.a); t += 864e5) {
        const iso = new Date(t).toISOString().slice(0, 10);
        if (new Set(assOk().filter((z) => z.doc !== a.doc && !z.h && z.da <= iso && iso <= z.a && c.dottori.some((m) => m.id === z.doc)).map((z) => z.doc)).size >= c.assentiMax) {
          out.ok.push("troppi assenti il " + dataIt(iso));
          break;
        }
      }
      return out;
    }
    function posto(id, m) {
      const r = id.match(/^R(\d+)-(.)-(\d)$/);
      if (r) return `${r[3] === "1" ? "prima" : "seconda"} reperibilità ${r[2] === "G" ? "diurna" : "notturna"} di ${dataIt(m + "-" + T.pad(r[1]))}`;
      const [d, h, a] = id.split("-");
      return a === "N" ? `notte di ${dataIt(m + "-" + T.pad(d))}` : `${T.ACT[a].toLowerCase()} ${T.HN[h]} di ${dataIt(m + "-" + T.pad(d))}`;
    }
    const scambia = (x, s1, s2) => {
      const t = { ...x.turni }, r = { ...x.rep }, o = (id) => id[0] === "R" ? r : t, a = o(s1)[s1];
      o(s1)[s1] = o(s2)[s2];
      o(s2)[s2] = a;
      return { t, r };
    };
    const chiave = (e) => e.filter((z) => z.lvl !== "buco").map((z) => z.d + z.testo);
    const base = (i, x) => new Set(chiave(T.verifica(i, x.turni, x.rep)));
    const cambioValido = (i, x, s1, s2, b) => {
      const n = scambia(x, s1, s2);
      return chiave(T.verifica(i, n.t, n.r)).every((z) => b.has(z));
    };
    const chi = (x, id) => (id[0] === "R" ? x.rep : x.turni || {})[id];
    const giornoDi = (id) => +String(id).match(/\d+/)[0];
    function mieiPosti(m, id) {
      const x = mese(m), i = input(m), L = [];
      for (const s of T.posti(i)) if ((x.turni || {})[s.id] === id) L.push({ ...s, k: s.act });
      for (const r of T.postiRep(i)) if ((x.rep || {})[r.id] === id) L.push({ ...r, k: "R" });
      return L.sort((a, b) => a.d - b.d);
    }
    function scambi(m, me, s1) {
      const x = mese(m), i = input(m), b = base(i, x), R = s1[0] === "R", t = oggi(), out = [];
      for (const d of i.cfg.dottori) if (d.id !== me && cfg().dottori.some((z) => z.id === d.id)) {
        for (const s of mieiPosti(m, d.id))
          if (s.k === "R" === R && s.act !== "SUP" && m + "-" + T.pad(s.d) >= t && !(R && s.d === giornoDi(s1) && s.r === +s1.slice(-1)) && !(!R && s1.startsWith(`${s.d}-${s.h}-${s.act}-`)) && cambioValido(i, x, s1, s.id, b)) out.push({ doc: d.id, id: s.id });
      }
      return out;
    }
    const soloCapo = (me) => capo(me) || no("Può farlo solo un amministratore.");
    const presente = (coll, id) => {
      const v = typeof id === "string" && ha(leggi()[coll], id) && leggi()[coll][id];
      return v ? clone(v) : no("La richiesta non c'è più: qualcuno l'ha già gestita.");
    };
    const conMese = (ym, f) => {
      if (!MESE.test(ym)) no("Mese non valido.");
      const x = clone(mese(ym));
      f(x);
      x.v = (x.v || 0) + 1;
      return ["mesi", ym, x];
    };
    function istantanea(x) {
      const o = cfg(), c = x.cfg ? T.norma(x.cfg) : clone(o), usa = /* @__PURE__ */ new Set([...Object.values(x.turni || {}), ...Object.values(x.rep || {})]);
      c.dottori = o.dottori.filter((d) => usa.has(d.id) || c.dottori.some((z) => z.id === d.id));
      delete c.usciti;
      return c;
    }
    const OP = {
      config(me, { c }) {
        soloCapo(me);
        const o = cfg(), n = T.norma(c), ids = (d) => d.map((z) => z.id).sort().join();
        if (ids(o.dottori) !== ids(n.dottori) || ids(o.usciti || []) !== ids(n.usciti || [])) no("L'elenco dei medici si cambia dalla pagina Medici. Ricarica e riprova.");
        n.amministratori = o.amministratori || [o.responsabile];
        n.responsabile = o.responsabile;
        for (const d of n.dottori) {
          d.nome = nome(d.id);
          for (const k of ["ore", "ferie", "soppresse", "radio", "saldo"]) if (!isFinite(d[k])) no("Controlla i numeri: ce n'è uno non valido.");
        }
        return { w: [["config", "main", n]] };
      },
      mese(me, { ym, x }) {
        soloCapo(me);
        if (!x || typeof x !== "object") no("Mese non valido.");
        if ((x.v || 0) !== (mese(ym).v || 0)) no("Questo mese è stato modificato da un altro dispositivo. Ora vedi la versione aggiornata: ripeti la modifica.");
        return { w: [conMese(ym, (y) => {
          for (const k of ["notti", "sabatiSO", "sedute", "turni", "rep", "blocchi", "cfg", "generato"]) if (x[k] !== void 0) y[k] = x[k];
          y.stato = x.stato === "pubblicato" && mese(ym).stato === "pubblicato" ? "pubblicato" : Object.keys(y.turni || {}).length ? "bozza" : "vuoto";
        })] };
      },
      pubblica(me, { ym }) {
        soloCapo(me);
        if (!Object.keys(mese(ym).turni || {}).length) no("Prima genera il turno.");
        return { w: [conMese(ym, (x) => {
          x.stato = "pubblicato";
          x.cfg = istantanea(x);
        })], n: [[cfg().dottori.map((d) => d.id), `È stato pubblicato il turno di ${nomeMese(ym)}.`]], m: "Pubblicato" };
      },
      riapri(me, { ym }) {
        soloCapo(me);
        return { w: [conMese(ym, (x) => {
          x.stato = "bozza";
        })], m: "Riportato in bozza: i colleghi non lo vedono più" };
      },
      assenza(me, { a }) {
        const C = capo(me), v = { doc: C ? a.doc : me, tipo: a.tipo, da: a.da, a: a.a, h: a.h || "", stato: "ok", at: Date.now() }, e = vaglia(v);
        if (e.no) no(e.no);
        if (C || !e.ok.length) return { w: [["assenze", uid2(), v]], m: "Assenza inserita" };
        v.stato = "attesa";
        v.perche = e.ok.join(", ");
        return { w: [["assenze", uid2(), v]], n: [[admin(), `${nome(me)} chiede ${T.KINDS[v.tipo].nome.toLowerCase()} dal ${dataIt(v.da)} al ${dataIt(v.a)}: ${v.perche}.`]], m: "Inviata: serve l'ok di un amministratore" };
      },
      "assenza-togli"(me, { id }) {
        const a = presente("assenze", id);
        if (!capo(me)) {
          if (a.doc !== me) no("Puoi togliere solo le tue assenze.");
          if (a.stato === "ok" && (a.da < oggi() || mese(a.da.slice(0, 7)).stato === "pubblicato" || mese(a.a.slice(0, 7)).stato === "pubblicato")) no("Il turno di quei giorni è già pubblicato: chiedi a un amministratore di toglierla.");
        }
        return { w: [["assenze", id, null]], m: "Assenza tolta" };
      },
      "assenza-esito"(me, { id, si }) {
        soloCapo(me);
        const a = presente("assenze", id);
        if (a.stato !== "attesa") no("Questa richiesta ha già una risposta.");
        a.stato = si ? "ok" : "no";
        return { w: [["assenze", id, a]], n: [[[a.doc], `${T.KINDS[a.tipo].nome} dal ${dataIt(a.da)} al ${dataIt(a.a)}: ${si ? "approvata" : "non approvata"}.`]], m: si ? "Approvata" : "Rifiutata" };
      },
      "cambio-chiedi"(me, { ym, s1, s2 }) {
        if (!MESE.test(ym) || mese(ym).stato !== "pubblicato") no("Si possono scambiare solo turni pubblicati.");
        const x = mese(ym);
        if (typeof s1 !== "string" || typeof s2 !== "string" || !ha(s1[0] === "R" ? x.rep : x.turni, s1) || chi(x, s1) !== me) no("Puoi cedere solo un turno tuo.");
        if (ym + "-" + T.pad(giornoDi(s1)) < oggi()) no("Questo turno è già passato.");
        if (Object.values(leggi().cambi).some((s) => s.ym === ym && ["attesa", "accettato"].includes(s.stato) && [s.s1, s.s2].includes(s1))) no("Per questo turno c'è già una richiesta in corso. Ritirala prima di farne un'altra.");
        const z = scambi(ym, me, s1).find((z2) => z2.id === s2) || no("Questo scambio non rispetta le regole o non è più disponibile.");
        return { w: [["cambi", uid2(), { ym, da: me, a: z.doc, s1, s2, stato: "attesa", at: Date.now() }]], n: [[[z.doc], `${nome(me)} ti propone un cambio: ti cede ${posto(s1, ym)} e prende ${posto(s2, ym)}.`]], m: "Richiesta inviata a " + nome(z.doc) };
      },
      "cambio-risposta"(me, { id, si }) {
        const s = presente("cambi", id);
        if (s.a !== me) no("Può rispondere solo il collega a cui è rivolta la richiesta.");
        if (s.stato !== "attesa") no("Questa richiesta ha già una risposta.");
        s.stato = si ? "accettato" : "no";
        return { w: [["cambi", id, s]], n: [si ? [admin(), `Cambio da approvare tra ${nome(s.da)} e ${nome(s.a)}: ${posto(s.s1, s.ym)} con ${posto(s.s2, s.ym)}.`] : [[s.da], `${nome(me)} non accetta il cambio di ${posto(s.s1, s.ym)}. Il turno resta com'era: puoi proporre un altro scambio.`]], m: si ? "Accettato: ora serve l'ok di un amministratore" : "Rifiutato" };
      },
      "cambio-ritira"(me, { id }) {
        const s = presente("cambi", id);
        if (s.da !== me) no("Può ritirarla solo chi l'ha inviata.");
        if (!["attesa", "accettato"].includes(s.stato)) no("Questa richiesta è già chiusa.");
        s.stato = "no";
        return { w: [["cambi", id, s]], n: [[[s.a], `${nome(me)} ha ritirato la richiesta di cambio per ${posto(s.s2, s.ym)}.`]], m: "Richiesta ritirata" };
      },
      "cambio-esito"(me, { id, si }) {
        soloCapo(me);
        const s = presente("cambi", id);
        if (s.stato !== "accettato") no("Prima serve il sì del collega.");
        if (!si) {
          s.stato = "no";
          return { w: [["cambi", id, s]], n: [[[s.da, s.a], `Un amministratore non ha approvato il cambio tra ${nome(s.da)} e ${nome(s.a)}. Il turno resta com'era.`]], m: "Rifiutato" };
        }
        const x = mese(s.ym), i = input(s.ym);
        if (chi(x, s.s1) !== s.da || chi(x, s.s2) !== s.a) no("Il turno è cambiato nel frattempo: il cambio non vale più. Rifiutalo.");
        if (!cambioValido(i, x, s.s1, s.s2, base(i, x))) no("Il cambio ora violerebbe una regola. Rifiutalo.");
        const n = scambia(x, s.s1, s.s2);
        s.stato = "fatto";
        return { w: [conMese(s.ym, (y) => {
          y.turni = n.t;
          y.rep = n.r;
          y.blocchi = { ...y.blocchi, [s.s1]: s.a, [s.s2]: s.da };
        }), ["cambi", id, s]], n: [[[s.da, s.a], `Cambio approvato: ${nome(s.a)} fa ${posto(s.s1, s.ym)}, ${nome(s.da)} fa ${posto(s.s2, s.ym)}.`]], m: "Cambio applicato al turno" };
      },
      letti(me, { ids }) {
        return { w: (Array.isArray(ids) ? ids : []).slice(0, 200).filter((id) => ha(leggi().avvisi, id) && leggi().avvisi[id].a === me).map((id) => ["avvisi", id, { ...leggi().avvisi[id], letto: true }]) };
      },
      profilo(me, { p }) {
        if (!cfg().dottori.some((d) => d.id === me)) no("Profilo non trovato.");
        const foto = p.foto === void 0 ? (leggi().profili[me] || {}).foto || "" : String(p.foto || ""), telefono = testo(p.telefono, 25, "Telefono"), email = testo(p.email, 120, "Email");
        if (p.foto && (foto.length > 4e4 || !/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/]+=*$/.test(foto))) no("La foto non è valida: scegli un'immagine JPG o PNG.");
        if (telefono && !/^\+?[\d ().\/-]{5,}$/.test(telefono)) no("Controlla il numero di telefono.");
        if (email && !/^[^\s@<>"']+@[^\s@<>"']+\.[^\s@<>"']+$/.test(email)) no("Controlla l'indirizzo email.");
        return { w: [["profili", me, { foto, telefono, email, qualifica: testo(p.qualifica, 60, "Qualifica"), nomeProprio: testo(p.nomeProprio, 40, "Nome"), visibile: !!p.visibile, mail: p.mail !== false }]], m: "Profilo salvato" };
      },
      "medico-aggiungi"(me, { d }) {
        soloCapo(me);
        const c = cfg(), n = nomeLibero(d.nome), ore = +d.ore;
        if (!(ore > 0 && ore <= 48)) no("Le ore a settimana vanno da 1 a 48.");
        const b = n.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "") || "medico";
        let id = b, k = 2;
        while (tutti().some((z) => z.id === id)) id = b + k++;
        c.dottori.push({ id, nome: n, ore, notti: !!d.notti, repNotte: !!d.repNotte, prima: !!d.prima, sola: !!d.sola, saldo: 0 });
        return { w: [["config", "main", c]], m: `${n} è in elenco. Entra nei turni dalla prossima generazione.`, id };
      },
      "medico-nome"(me, { id, nome: v }) {
        soloCapo(me);
        const c = cfg(), d = c.dottori.concat(c.usciti || []).find((z) => z.id === id) || no("Medico non trovato.");
        d.nome = nomeLibero(v, id);
        return { w: [["config", "main", c]], m: "Nome cambiato in tutti i turni" };
      },
      "medico-togli"(me, { id }) {
        soloCapo(me);
        const c = cfg(), k = c.dottori.findIndex((z) => z.id === id);
        if (k < 0) no("Medico non trovato.");
        if (capo(id)) no("È un amministratore: prima togligli questo ruolo.");
        if (c.dottori.length < 3) no("Servono almeno due medici in elenco.");
        const [d] = c.dottori.splice(k, 1), w = [["config", "main", c]];
        c.usciti = [...c.usciti || [], { ...d, uscito: oggi() }];
        for (const ym in leggi().mesi) if (mese(ym).stato !== "pubblicato") {
          const x = mese(ym);
          if ([x.turni, x.rep, x.blocchi].some((o) => Object.values(o || {}).includes(id)) || (x.notti || []).some((n) => n.doc === id)) w.push(conMese(ym, (y) => {
            for (const o of [y.turni, y.rep, y.blocchi]) for (const s in o || {}) if (o[s] === id) delete o[s];
            for (const n of y.notti || []) if (n.doc === id) n.doc = null;
          }));
        }
        for (const [s, v] of Object.entries(leggi().cambi)) if ((v.da === id || v.a === id) && ["attesa", "accettato"].includes(v.stato)) w.push(["cambi", s, { ...v, stato: "no" }]);
        if (leggi().profili[id]) w.push(["profili", id, null]);
        return { w, m: `${d.nome} non è più in elenco. Lo storico dei suoi turni resta.` };
      },
      amministratore(me, { id, si }) {
        soloCapo(me);
        const c = cfg();
        if (!c.dottori.some((d) => d.id === id)) no("Medico non trovato.");
        const s = new Set(admin());
        if (si) s.add(id);
        else s.delete(id);
        if (!s.size) no("Serve almeno un amministratore.");
        c.amministratori = [...s];
        c.responsabile = c.amministratori[0];
        return { w: [["config", "main", c]], n: [[[id], si ? `${nome(me)} ti ha nominato amministratore dei turni.` : `${nome(me)} ti ha tolto il ruolo di amministratore.`]], m: si ? `${nome(id)} ora è amministratore` : `${nome(id)} non è più amministratore` };
      },
      "medico-riattiva"(me, { id }) {
        soloCapo(me);
        const c = cfg(), k = (c.usciti || []).findIndex((z) => z.id === id);
        if (k < 0) no("Medico non trovato.");
        const [d] = c.usciti.splice(k, 1);
        nomeLibero(d.nome, id);
        delete d.uscito;
        c.dottori.push(d);
        return { w: [["config", "main", c]], m: `${d.nome} è di nuovo in elenco` };
      }
    };
    function nomeLibero(v, id) {
      const n = testo(v, 40, "Nome");
      if (n.length < 2 || !/^[\p{L}][\p{L} .'’-]*$/u.test(n)) no("Scrivi un nome valido, almeno due lettere.");
      if (cfg().dottori.some((d) => d.id !== id && d.nome.toLowerCase() === n.toLowerCase())) no("C'è già un medico con questo nome: aggiungi l'iniziale.");
      return n;
    }
    function esegui(me, op, arg) {
      if (!ha(OP, op)) no("Operazione non prevista.");
      const r = OP[op](me, arg || {}), w = r.w.slice(), attivi = new Set(cfg().dottori.map((d) => d.id));
      for (const [ids, t] of r.n || []) for (const a of new Set(ids)) if (a !== me || op === "cambio-esito" || op === "pubblica") {
        if (attivi.has(a)) w.push(["avvisi", uid2(), { a, testo: t, at: Date.now(), letto: false }]);
      }
      return { w, m: r.m || "", id: r.id };
    }
    function vista(me) {
      const D = leggi(), C = capo(me), sel = (o, f) => Object.fromEntries(Object.entries(o).filter(([, v]) => f(v)));
      return {
        config: D.config,
        mesi: C ? D.mesi : sel(D.mesi, (x) => x.stato === "pubblicato"),
        assenze: C ? D.assenze : Object.fromEntries(Object.entries(D.assenze).filter(([, a]) => a.doc === me || a.stato === "ok" || !a.stato).map(([k, a]) => [k, a.doc === me ? a : coperta(a)])),
        cambi: C ? D.cambi : sel(D.cambi, (s) => s.da === me || s.a === me),
        avvisi: sel(D.avvisi, (a) => a.a === me),
        profili: Object.fromEntries(Object.entries(D.profili).map(([k, p]) => [k, k === me ? p : { foto: p.foto, qualifica: p.qualifica, nomeProprio: p.nomeProprio, visibile: p.visibile, ...p.visibile ? { telefono: p.telefono, email: p.email } : {} }]))
      };
    }
    const coperta = (a) => ({ doc: a.doc, da: a.da, a: a.a, h: a.h || "", stato: "ok", tipo: ["X", "AS", "AR"].includes(a.tipo) ? a.tipo : a.tipo === "RC" ? "AR" : "AS" });
    return { admin, cfg, tutti, nome, capo, mese, assOk, input, storico, usati, banca, err, vaglia, posto, mieiPosti, scambi, esegui, vista, coperta };
  }
  root.iTurniLogica = { Logica: Logica2, Rifiuto: Rifiuto2, COLL: COLL2, piu, nomeMese, dataIt, uid: uid2, hm, ho, shm, clone, spettanza, oggiRoma, MESI, GG, VUOTO };
  if (typeof module !== "undefined") module.exports = root.iTurniLogica;
})(typeof window !== "undefined" ? window : globale);
var iTurniLogica = globale.iTurniLogica;
const F_DATI = "Dati", F_ACCESSI = "Accessi", GG_SESSIONE = 180, FUSO = "Europe/Rome";
const { Logica, Rifiuto, COLL, uid } = iTurniLogica;
const nega = (m, http) => {
  const e = new Rifiuto(m);
  e.http = http || 400;
  throw e;
};
const haK = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
const prop = () => PropertiesService.getScriptProperties();
const oggiG = () => Utilities.formatDate(/* @__PURE__ */ new Date(), FUSO, "yyyy-MM-dd");
const hex = (s) => Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, s, Utilities.Charset.UTF_8).map((b) => ("0" + (b & 255).toString(16)).slice(-2)).join("");
const casuale = () => (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, "");
const cifre = () => ("00000" + parseInt(hex(casuale()).slice(0, 12), 16) % 1e6).slice(-6);
function apriFoglio(nome) {
  const s = SpreadsheetApp.openById(prop().getProperty("FOGLIO") || nega("Il foglio non è ancora pronto: apri il Foglio Google e usa il menu Dotturni, Prepara.", 503)), f = s.getSheetByName(nome), R = f.getDataRange().getValues(), riga = {}, D = {};
  for (let i = 1; i < R.length; i++) {
    const k = String(R[i][0]);
    if (!k) continue;
    riga[k] = i + 1;
    const p = k.indexOf("/"), c = k.slice(0, p);
    (D[c] = D[c] || {})[k.slice(p + 1)] = JSON.parse(R[i][1]);
  }
  return { D, scrivi(w) {
    const nuove = [], via = [], ult = {};
    for (const [c, id, v] of w) ult[c + "/" + id] = [c, id, v];
    for (const k in ult) if (ult[k][2] !== null && JSON.stringify(ult[k][2]).length > 49e3) nega("Dati troppo grandi per una casella del foglio.");
    for (const k in ult) {
      const [c, id, v] = ult[k];
      if (v === null) {
        if (riga[k]) via.push(riga[k]);
        if (D[c]) delete D[c][id];
      } else {
        (D[c] = D[c] || {})[id] = v;
        if (riga[k]) f.getRange(riga[k], 2).setValue(JSON.stringify(v));
        else nuove.push([k, JSON.stringify(v)]);
      }
    }
    if (nuove.length) f.getRange(f.getLastRow() + 1, 1, nuove.length, 2).setNumberFormat("@").setValues(nuove);
    via.sort((a, b) => b - a).forEach((r) => f.deleteRow(r));
    if (w.some((z) => nome === F_DATI || z[0] === "utente" || z[0] === "invito")) prop().setProperty("rev", String(+(prop().getProperty("rev") || 0) + 1));
    SpreadsheetApp.flush();
  } };
}
const dati = () => {
  const f = apriFoglio(F_DATI);
  for (const c of COLL) f.D[c] = f.D[c] || {};
  return f;
};
const accessi = () => {
  const f = apriFoglio(F_ACCESSI);
  for (const c of ["utente", "sessione", "codice", "invito"]) f.D[c] = f.D[c] || {};
  return f;
};
let daSpedire = [];
const spedisci = (a, oggetto, testo, utile) => daSpedire.push({ a, oggetto, testo, utile });
function invia() {
  for (const m of daSpedire) try {
    if (MailApp.getRemainingDailyQuota() > (m.utile ? 0 : 15)) MailApp.sendEmail({ to: m.a, subject: m.oggetto, body: m.testo + "\n\nMessaggio automatico di Dotturni. Non contiene dati sanitari. Se non sai di cosa si tratta, ignoralo.", name: "Dotturni" });
    else if (m.utile) nega("Per oggi il servizio ha finito gli invii di posta. Riprova domani.", 429);
  } catch (e) {
    if (e instanceof Rifiuto) throw e;
    console.error("posta: " + e.message);
    if (m.utile) nega("L'email non è partita. Controlla l'indirizzo e riprova.");
  } finally {
    m.fatto = 1;
  }
  daSpedire = [];
}
const sito = () => prop().getProperty("SITO") || "";
const posta = (v) => {
  v = String(v || "").trim().toLowerCase();
  if (v.length > 120 || !/^[^\s@<>"',;]+@[^\s@<>"',;]+\.[^\s@<>"',;]+$/.test(v)) nega("Controlla l'indirizzo email.");
  return v;
};
function frena(chiave, max, minuti) {
  const c = CacheService.getScriptCache(), k = "f:" + hex(chiave).slice(0, 40), n = +(c.get(k) || 0);
  if (n >= max) nega("Troppi tentativi. Riprova più tardi.", 429);
  c.put(k, String(n + 1), minuti * 60);
}
const perEmail = (A, e) => Object.keys(A.D.utente).find((k) => A.D.utente[k].email === e);
const mailDi = (A, medico) => Object.values(A.D.utente).filter((u) => u.medico === medico && u.stato === "attivo").map((u) => u.email);
function mandaCodice(A, u, conferma) {
  const id = casuale(), c = cifre(), dura = conferma ? 24 * 60 : 15, w = Object.keys(A.D.codice).filter((k) => A.D.codice[k].utente === u || A.D.codice[k].scade < Date.now()).map((k) => ["codice", k, null]);
  A.scrivi([...w, ["codice", id, { utente: u, h: hex(id + c), prove: 0, scade: Date.now() + dura * 6e4 }]]);
  const e = A.D.utente[u].email, link = sito() + "#codice=" + id + "." + c;
  spedisci(e, conferma ? "Conferma il tuo indirizzo per Dotturni" : "Il tuo codice per entrare in Dotturni: " + c, conferma ? `Per confermare la registrazione apri questo indirizzo:
${link}

oppure scrivi nella pagina il codice ${c}.

Vale 24 ore.` : `Il codice è ${c}. Scrivilo nella pagina, oppure apri:
${link}

Vale 15 minuti e si usa una volta sola. Non darlo a nessuno.`, true);
  return id;
}
function sessione(A, u) {
  const t = casuale(), w = Object.keys(A.D.sessione).filter((k) => A.D.sessione[k].scade < Date.now()).map((k) => ["sessione", k, null]);
  A.scrivi([...w, ["sessione", hex(t), { utente: u, scade: Date.now() + GG_SESSIONE * 864e5 }]]);
  return t;
}
function chiE(A, token) {
  const s = token && A.D.sessione[hex(String(token))], u = s && s.scade > Date.now() && A.D.utente[s.utente];
  if (!u || u.stato !== "attivo") nega("Entra per continuare.", 401);
  return u.medico;
}
const viaUtente = (A, u) => [["utente", u, null], ...["sessione", "codice"].flatMap((c) => Object.keys(A.D[c]).filter((k) => A.D[c][k].utente === u).map((k) => [c, k, null]))];
function collega(D, A, L, u, medico) {
  if (!L.cfg().dottori.some((d) => d.id === medico)) nega("Medico non trovato.");
  if (Object.values(A.D.utente).some((z) => z.medico === medico && z.stato === "attivo")) nega("Questo medico ha già un accesso.");
  const x = A.D.utente[u], m = x.modulo || {};
  A.scrivi([["utente", u, { email: x.email, medico, stato: "attivo", informativa: x.informativa, at: x.at }], ["invito", hex(x.email), null]]);
  if (!D.D.profili[medico]) D.scrivi([["profili", medico, { foto: "", nomeProprio: m.nomeProprio || "", telefono: m.telefono || "", email: x.email, qualifica: m.qualifica || "", visibile: false, mail: true }]]);
}
function statoPer(D, A, me) {
  const L = Logica(() => D.D, oggiG), v = L.vista(me);
  if (!L.cfg().dottori.some((d) => d.id === me)) nega("Il tuo accesso è stato chiuso.", 401);
  const P = {};
  for (const id in v.profili) P[id] = Object.assign({}, v.profili[id], { foto: v.profili[id].foto ? "h:" + hex(v.profili[id].foto).slice(0, 12) : "" });
  const o = { io: me, rev: +(prop().getProperty("rev") || 0), dati: Object.assign({}, v, { profili: P }), email: mailDi(A, me)[0] };
  if (L.capo(me)) {
    o.accessi = {};
    o.inAttesa = [];
    for (const k in A.D.utente) {
      const u = A.D.utente[k];
      if (u.stato === "attivo") o.accessi[u.medico] = { email: u.email };
      else if (u.stato === "attesa") o.inAttesa.push({ id: k, email: u.email, modulo: u.modulo });
    }
    for (const k in A.D.invito) {
      const i = A.D.invito[k];
      if (!o.accessi[i.medico]) o.accessi[i.medico] = { invito: i.email };
    }
  }
  return o;
}
const APERTE = {
  apertura(b) {
    const c = dati().D.config.main;
    return { titolare: c && c.titolare || "", contatto: c && c.contatto || "", pronto: !!c };
  },
  registra(b) {
    const e = posta(b.email), m = b.modulo || {}, t = (v, n, q) => {
      v = String(v || "").trim();
      if (v.length > n) nega(q + ": troppo lungo.");
      return v;
    };
    frena("r:" + e, 4, 60);
    const mod = { nomeProprio: t(m.nomeProprio, 40, "Nome"), cognome: t(m.cognome, 40, "Cognome"), telefono: t(m.telefono, 25, "Telefono"), qualifica: t(m.qualifica, 60, "Qualifica") };
    if (mod.nomeProprio.length < 2 || mod.cognome.length < 2) nega("Scrivi nome e cognome.");
    if (mod.telefono && !/^\+?[\d ().\/-]{5,}$/.test(mod.telefono)) nega("Controlla il numero di telefono.");
    if (b.letto !== true) nega("Prima leggi l'informativa e spunta la casella.");
    const A = accessi(), g = perEmail(A, e);
    if (g && A.D.utente[g].stato !== "conferma") return { passo: "codice", id: mandaCodice(A, g, false) };
    if (!A.D.invito[hex(e)]) frena("registrazioni " + oggiG(), 15, 360);
    const u = g || uid(), w = Object.keys(A.D.utente).filter((k) => k !== u && A.D.utente[k].stato === "conferma" && A.D.utente[k].at < Date.now() - 2 * 864e5).map((k) => ["utente", k, null]);
    A.scrivi([...w, ["utente", u, { email: e, modulo: mod, stato: "conferma", informativa: (/* @__PURE__ */ new Date()).toISOString(), at: Date.now() }]]);
    return { passo: "codice", id: mandaCodice(A, u, true) };
  },
  entra(b) {
    const e = posta(b.email);
    frena("e:" + e, 5, 30);
    const A = accessi(), u = perEmail(A, e);
    return { passo: "codice", id: u ? mandaCodice(A, u, A.D.utente[u].stato === "conferma") : casuale() };
  },
  // stessa risposta anche se l'indirizzo non c'è
  codice(b) {
    const A = accessi(), id = String(b.id || ""), k = haK(A.D.codice, id) && A.D.codice[id];
    if (!k || k.scade < Date.now()) nega("Il codice è scaduto o non è valido. Chiedine un altro.");
    if (k.h !== hex(id + String(b.codice || "").replace(/\D/g, ""))) {
      A.scrivi([["codice", id, k.prove >= 4 ? null : Object.assign({}, k, { prove: k.prove + 1 })]]);
      nega(k.prove >= 4 ? "Troppi errori: chiedi un altro codice." : "Codice sbagliato. Controlla l'ultima email ricevuta.");
    }
    const D = dati(), L = Logica(() => D.D, oggiG), u = k.utente, x = A.D.utente[u];
    let w = [["codice", id, null]];
    if (x.stato === "conferma") {
      const inv = A.D.invito[hex(x.email)];
      A.scrivi(w);
      w = [];
      if (inv) collega(D, A, L, u, inv.medico);
      else {
        A.scrivi([["utente", u, Object.assign({}, x, { stato: "attesa" })]]);
        for (const a of L.admin()) for (const m of mailDi(A, a)) spedisci(m, "Dotturni: una persona chiede di entrare", `${x.modulo.nomeProprio} ${x.modulo.cognome} si è registrato con ${x.email}.

Controlla che sia un collega e approva o rifiuta dalla pagina Medici:
${sito()}#medici`);
      }
    } else A.scrivi(w);
    if (A.D.utente[u].stato !== "attivo") return { passo: "attesa" };
    return { token: sessione(A, u), stato: statoPer(D, A, A.D.utente[u].medico) };
  },
  esci(b) {
    const A = accessi(), h = hex(String(b.token || ""));
    if (A.D.sessione[h]) A.scrivi([["sessione", h, null]]);
    return {};
  }
};
const GESTIONE = {
  invita(b, D, A, L) {
    const e = posta(b.email), g = perEmail(A, e), d = L.cfg().dottori.find((z) => z.id === b.medico) || nega("Medico non trovato.");
    if (mailDi(A, d.id).length) nega("Questo medico ha già un accesso.");
    if (g && A.D.utente[g].stato === "attivo") nega("Questo indirizzo è già usato da un altro medico.");
    if (g && A.D.utente[g].stato === "attesa") {
      collega(D, A, L, g, d.id);
      spedisci(e, "Il tuo accesso a Dotturni è attivo", `Ora puoi entrare con questo indirizzo:
${sito()}`);
      return "Era già registrato: accesso attivato";
    }
    A.scrivi([...Object.keys(A.D.invito).filter((k) => A.D.invito[k].medico === d.id).map((k) => ["invito", k, null]), ["invito", hex(e), { email: e, medico: d.id }]]);
    spedisci(e, "Attiva il tuo accesso ai turni", `Ciao, i turni del reparto si consultano da questa pagina:
${sito()}#registrati

Registrati con questo stesso indirizzo email. Riceverai un'email per confermare e poi potrai entrare subito.

Non devi installare nulla.`);
    return "Invito inviato a " + e;
  },
  approva(b, D, A, L) {
    const u = haK(A.D.utente, b.utente) && A.D.utente[b.utente];
    if (!u || u.stato !== "attesa") nega("Questa richiesta ha già una risposta.");
    collega(D, A, L, b.utente, b.medico);
    spedisci(u.email, "Il tuo accesso a Dotturni è attivo", `Un amministratore ha approvato la tua registrazione. Entra con questo indirizzo email:
${sito()}`);
    return "Accesso attivato";
  },
  rifiuta(b, D, A) {
    const u = haK(A.D.utente, b.utente) && A.D.utente[b.utente];
    if (!u || u.stato === "attivo") nega("Questa richiesta ha già una risposta.");
    A.scrivi(viaUtente(A, b.utente));
    return "Richiesta rifiutata, dati cancellati";
  },
  chiudi(b, D, A, L, me) {
    if (b.medico === me) nega("Non puoi chiudere il tuo accesso.");
    chiudi(A, b.medico);
    return "Accesso chiuso";
  }
};
function chiudi(A, medico) {
  A.scrivi([...Object.keys(A.D.utente).filter((k) => A.D.utente[k].medico === medico).flatMap((k) => viaUtente(A, k)), ...Object.keys(A.D.invito).filter((k) => A.D.invito[k].medico === medico).map((k) => ["invito", k, null])]);
}
function rispondi(b) {
  const op = String(b.op || "");
  if (haK(APERTE, op)) return APERTE[op](b);
  const A = accessi(), me = chiE(A, b.token), D = dati(), L = Logica(() => D.D, oggiG);
  if (!L.cfg().dottori.some((d) => d.id === me)) nega("Il tuo accesso è stato chiuso.", 401);
  if (op === "stato") {
    CacheService.getScriptCache().put("s:" + hex(String(b.token)), "1", 600);
    return statoPer(D, A, me);
  }
  if (op === "foto") {
    const o = {};
    for (const id of (b.ids || []).slice(0, 60)) if (haK(D.D.profili, id)) o[id] = D.D.profili[id].foto || "";
    return { foto: o };
  }
  if (op === "esporta") {
    if (!L.capo(me)) nega("Può farlo solo un amministratore.", 403);
    return { formato: "turni-medici", creato: (/* @__PURE__ */ new Date()).toISOString(), dati: Object.assign({}, D.D, { avvisi: {} }) };
  }
  if (haK(GESTIONE, op)) {
    if (!L.capo(me)) nega("Può farlo solo un amministratore.", 403);
    const m = GESTIONE[op](b, D, A, L, me);
    return { m, stato: statoPer(D, A, me) };
  }
  const r = L.esegui(me, op, b.arg), w = r.w.slice(), nuovi = w.filter((z) => z[0] === "avvisi" && z[2] && !z[2].letto).map((z) => z[2]);
  for (const a of nuovi.map((z) => z.a).filter((v, i, l) => l.indexOf(v) === i)) Object.entries(D.D.avvisi).filter((z) => z[1].a === a).sort((x, y) => y[1].at - x[1].at).slice(40).forEach((z) => w.push(["avvisi", z[0], null]));
  D.scrivi(w);
  if (op === "medico-togli") chiudi(A, b.arg.id);
  for (const n of nuovi) if (n.a !== me && (D.D.profili[n.a] || {}).mail !== false) for (const m of mailDi(A, n.a)) spedisci(m, op === "pubblica" ? "Dotturni: è uscito il nuovo turno" : "Dotturni: hai un nuovo avviso", (op.indexOf("assenza") === 0 ? "C'è una novità su una richiesta di assenza." : n.testo) + "\n\nApri " + sito() + (op.indexOf("cambio") === 0 || op.indexOf("assenza") === 0 ? "#richieste" : ""));
  return { m: r.m, id: r.id, stato: statoPer(D, A, me) };
}
function doPost(e) {
  let o, blocco;
  daSpedire = [];
  try {
    if (!e || !e.postData || e.postData.contents.length > 3e6) nega("Richiesta non valida.");
    const b = JSON.parse(e.postData.contents);
    if (b.op === "stato" && b.rev && b.rev === +(prop().getProperty("rev") || 0) && CacheService.getScriptCache().get("s:" + hex(String(b.token)))) o = { uguale: true };
    else {
      blocco = LockService.getScriptLock();
      if (!blocco.tryLock(25e3)) nega("Il servizio è occupato. Riprova tra poco.");
      o = rispondi(b);
    }
  } catch (x) {
    if (x instanceof Rifiuto) o = { errore: x.message, http: x.http || 400 };
    else {
      console.error(x.stack || x);
      o = { errore: "Il servizio non risponde. Riprova tra poco.", http: 500 };
    }
  } finally {
    if (blocco) blocco.releaseLock();
  }
  try {
    invia();
  } catch (x) {
    o = { errore: x.message, http: x.http || 400 };
  }
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}
function doGet() {
  return ContentService.createTextOutput("Dotturni: questo indirizzo serve alle pagine dell'app.");
}
function onOpen() {
  SpreadsheetApp.getUi().createMenu("Dotturni").addItem("1. Prepara il foglio", "prepara").addItem("2. Carica i dati della prova", "carica").addItem("3. Invita gli amministratori", "invitaAdmin").addToUi();
}
function prepara() {
  const s = SpreadsheetApp.getActiveSpreadsheet(), ui = SpreadsheetApp.getUi();
  for (const n of [F_DATI, F_ACCESSI]) if (!s.getSheetByName(n)) {
    const f = s.insertSheet(n);
    f.getRange("A:B").setNumberFormat("@");
    f.getRange(1, 1, 1, 2).setValues([["chiave", "valore"]]);
    f.setFrozenRows(1);
  }
  prop().setProperty("FOGLIO", s.getId());
  const r = ui.prompt("Indirizzo del sito", "Incolla l'indirizzo della pagina su GitHub, per esempio https://nome.github.io/dotturni/", ui.ButtonSet.OK_CANCEL), u = r.getResponseText().trim();
  if (r.getSelectedButton() !== ui.Button.OK) return;
  if (!/^https:\/\/[^\s#]+$/.test(u)) return ui.alert("L'indirizzo deve iniziare con https://. Riprova.");
  prop().setProperty("SITO", u.replace(/\/?$/, "/"));
  ui.alert("Foglio pronto. Ora il passo 2 del menu.");
}
function carica() {
  SpreadsheetApp.getUi().showModalDialog(HtmlService.createHtmlOutput('<p style="font-family:sans-serif">Scegli il file scaricato dalla versione di prova con "Copia dei dati".</p><input type="file" id="f" accept=".json"><p id="e" style="font-family:sans-serif"></p><script>document.getElementById("f").onchange=async function(){var e=document.getElementById("e");e.textContent="Carico…";google.script.run.withSuccessHandler(function(m){e.textContent=m}).withFailureHandler(function(x){e.textContent=x.message}).caricaDati(await this.files[0].text())}<\/script>').setWidth(460).setHeight(200), "Dati della prova");
}
function caricaDati(testo) {
  let o;
  try {
    o = JSON.parse(testo);
  } catch (e) {
    throw new Error("Il file non si legge. Scaricalo di nuovo.");
  }
  const d = o.dati;
  if (o.formato !== "turni-medici" || !d || !d.config || !d.config.main) throw new Error('Non è il file giusto: serve quello di "Copia dei dati".');
  const D = dati();
  if (Object.keys(D.D.config).length) throw new Error("Il foglio contiene già dei dati: non li sovrascrivo. Per ricominciare svuota il foglio Dati, tranne la prima riga.");
  const w = [];
  for (const c of COLL) for (const id in d[c] || {}) w.push([c, id, d[c][id]]);
  D.scrivi(w);
  return "Caricati " + w.length + " elementi. Puoi chiudere e passare al punto 3.";
}
function invitaAdmin() {
  const ui = SpreadsheetApp.getUi(), D = dati(), A = accessi(), L = Logica(() => D.D, oggiG);
  if (!D.D.config.main) return ui.alert("Prima carica i dati, punto 2.");
  if (!sito()) return ui.alert("Prima prepara il foglio, punto 1.");
  for (const id of L.admin()) {
    if (mailDi(A, id).length) {
      ui.alert(L.nome(id) + " ha già un accesso.");
      continue;
    }
    const r = ui.prompt("Amministratore: " + L.nome(id), "Scrivi la sua email. Riceverà l'invito subito.", ui.ButtonSet.OK_CANCEL);
    if (r.getSelectedButton() !== ui.Button.OK) continue;
    daSpedire = [];
    try {
      ui.alert(GESTIONE.invita({ email: r.getResponseText(), medico: id }, D, A, L));
      invia();
    } catch (e) {
      ui.alert(e.message);
    }
  }
}
