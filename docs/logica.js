/* Regole di accesso e operazioni di Dotturni. Lo stesso file gira nel browser e sul server:
   il browser lo usa per rispondere subito, il server per decidere davvero. */
(function (root) {
'use strict';
const T = root.Turni || require('./engine.js');
const MESI = ['gennaio','febbraio','marzo','aprile','maggio','giugno','luglio','agosto','settembre','ottobre','novembre','dicembre'], GG = ['dom','lun','mar','mer','gio','ven','sab'];
const COLL = ['config', 'mesi', 'assenze', 'cambi', 'avvisi', 'profili'];
class Rifiuto extends Error {}
const ha = (o, k) => Object.prototype.hasOwnProperty.call(o || {}, k);
const no = m => { throw new Rifiuto(m); };
const clone = o => JSON.parse(JSON.stringify(o));
const piu = (ym, n) => { const [y, m] = ym.split('-').map(Number), d = new Date(Date.UTC(y, m - 1 + n, 1)); return d.getUTCFullYear() + '-' + T.pad(d.getUTCMonth() + 1); };
const nomeMese = ym => MESI[+ym.slice(5) - 1] + ' ' + ym.slice(0, 4);
const dataIt = iso => { const [y, m, d] = iso.split('-').map(Number); return GG[new Date(Date.UTC(y, m - 1, d)).getUTCDay()] + ' ' + d + ' ' + MESI[m - 1].slice(0, 3); };
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 9);
const hm = v => { const m = Math.round(Math.abs(v) * 60), h = m / 60 | 0, r = m % 60; return h + (r ? 'h' + T.pad(r) : ''); }, ho = v => hm(v) + (Math.round(v * 60) % 60 ? '' : ' ore'), shm = v => (Math.round(v * 60) > 0 ? '+' : Math.round(v * 60) < 0 ? '−' : '') + hm(v);
const spettanza = { F: 'ferie', FS: 'soppresse', RR: 'radio' };
const DATA = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/, MESE = /^\d{4}-(0[1-9]|1[0-2])$/;
const dataVera = s => typeof s === 'string' && DATA.test(s) && !isNaN(Date.parse(s)) && new Date(Date.parse(s)).toISOString().slice(0, 10) === s;
const testo = (v, max, nome) => { v = String(v ?? '').trim().replace(/\s+/g, ' '); if (v.length > max) no(`${nome}: massimo ${max} caratteri.`); return v; };
const VUOTO = () => ({ stato: 'vuoto', notti: [], sabatiSO: [], sedute: [], turni: {}, rep: {}, blocchi: {} });
const oggiRoma = () => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Rome' }).format(new Date());

/* leggi: funzione che restituisce i dati correnti {config, mesi, assenze, cambi, avvisi, profili} */
function Logica(leggi, oggi = oggiRoma) {
  const cfg = () => T.norma(leggi().config.main);
  const tutti = () => { const c = cfg(); return c.dottori.concat(c.usciti || []); };
  const nome = id => (tutti().find(d => d.id === id) || { nome: id }).nome;
  const admin = () => { const c = cfg(); return (c.amministratori || [c.responsabile]).filter(id => c.dottori.some(d => d.id === id)); }, capo = id => !!id && admin().includes(id); // il primo sì di uno dei due basta
  const mese = m => leggi().mesi[m] || VUOTO();
  const assOk = () => Object.values(leggi().assenze).filter(a => a.stato !== 'attesa' && a.stato !== 'no');
  // un mese pubblicato resta con le regole e i medici di allora; solo i nomi si aggiornano
  const cfgMese = x => { if (x.stato !== 'pubblicato' || !x.cfg) return cfg(); const c = T.norma(x.cfg), N = Object.fromEntries(tutti().map(d => [d.id, d.nome])); for (const d of c.dottori) d.nome = N[d.id] || d.nome; return c; };
  function input(m) {
    const x = mese(m), p = leggi().mesi[piu(m, -1)];
    const i = { ym: m, cfg: cfgMese(x), notti: x.notti || [], sabatiSO: x.sabatiSO || [], sedute: x.sedute || [], assenze: assOk().map(a => ({ ...a, h: a.h || '' })), ctx: {} };
    if (p && p.turni && Object.keys(p.turni).length) i.ctx = T.contesto({ ...i, ym: piu(m, -1), cfg: p.cfg ? T.norma(p.cfg) : i.cfg, notti: p.notti || [], sabatiSO: p.sabatiSO || [], sedute: p.sedute || [] }, p.turni);
    let sal; Object.defineProperty(i, 'saldi', { enumerable: true, get: () => sal = sal || storico(m) });
    return i;
  }
  function storico(m) { // scostamenti accumulati nei mesi pubblicati prima di m
    const st = {}; for (const d of tutti()) st[d.id] = { ore: +d.saldo || 0 };
    for (const k of Object.keys(leggi().mesi).sort()) if (k < m && mese(k).stato === 'pubblicato') {
      const i = input(k), x = mese(k), s = T.stat(i, x.turni, x.rep), q = T.quote(i, s);
      for (const id in s) { const a = st[id]; if (!a) continue; a.ore += s[id].banca; for (const z of T.METR) a[z] = (a[z] || 0) + s[id][z] - q[id][z]; }
    }
    return st;
  }
  const usati = (doc, tipo, y) => Object.values(leggi().assenze).filter(a => a.doc === doc && a.tipo === tipo && a.stato !== 'no').reduce((n, a) => n + (T.conta(cfg(), tipo, a.da, a.a)[y] || 0), 0);
  function banca(doc) { // saldo dei mesi pubblicati meno i recuperi già chiesti nei mesi non ancora pubblicati
    const c = cfg(), d = c.dottori.find(z => z.id === doc); if (!d) return 0;
    let n = 0; for (const a of Object.values(leggi().assenze)) if (a.doc === doc && a.tipo === 'RC' && a.stato !== 'no') for (let t = Date.parse(a.da); t <= Date.parse(a.a); t += 864e5) { const iso = new Date(t).toISOString().slice(0, 10); if (mese(iso.slice(0, 7)).stato !== 'pubblicato' && Object.keys(T.conta(c, 'RC', iso, iso)).length) n++; }
    return storico('9999-99')[doc].ore - n * T.dovuteGiorno(c, d);
  }
  const err = m => { const x = mese(m); return T.verifica(input(m), x.turni || {}, x.rep || {}); };
  function vaglia(a) { // controlli su una richiesta: testo per chi la compila, blocco, motivi per passare da un amministratore
    const c = cfg(), d = c.dottori.find(z => z.id === a.doc), k = T.KINDS[a.tipo], out = { testo: k ? k.spiega : '', no: '', ok: [] };
    if (!d || !k || k.nascosto || !['', 'M', 'P', 'N'].includes(a.h || '')) return { ...out, no: 'Richiesta non valida.' };
    if (!dataVera(a.da) || !dataVera(a.a) || a.a < a.da) return { ...out, no: 'Controlla le date: la fine viene prima dell\'inizio.' };
    if ((Date.parse(a.a) - Date.parse(a.da)) / 864e5 > 366) return { ...out, no: 'Il periodo è troppo lungo.' };
    if (a.h && a.tipo !== 'X') return { ...out, no: 'Mattina, pomeriggio o notte si possono scegliere solo per l\'indisponibilità.' };
    if (Object.values(leggi().assenze).some(z => z.doc === a.doc && z.stato !== 'no' && !z.h && !a.h && z.da <= a.a && a.da <= z.a)) return { ...out, no: 'C\'è già un\'assenza in questi giorni.' };
    const q = T.conta(c, a.tipo, a.da, a.a), tot = Object.values(q).reduce((x, y) => x + y, 0);
    if (spettanza[a.tipo]) {
      const n = d[spettanza[a.tipo]];
      if (!n) return { ...out, no: `Per ${d.nome} non risultano giorni di ${k.nome.toLowerCase()}. Un amministratore può inserirli in Regole.` };
      if (!tot) return { ...out, no: 'In queste date ci sono solo domeniche o festivi: non serve chiedere ferie.' };
      if (a.tipo === 'RR' && tot !== n) return { ...out, no: `Vanno presi tutti insieme: ${n} giorni consecutivi. Qui sono ${tot}.` };
      for (const y in q) { const r = n - usati(a.doc, a.tipo, y); if (q[y] > r) return { ...out, no: `Nel ${y} restano ${r} giorni su ${n}: ne stai chiedendo ${q[y]}.` }; }
      out.testo += ` Questa richiesta vale ${tot} ${tot > 1 ? 'giorni' : 'giorno'}. Dopo ne restano ${Object.keys(q).map(y => `${n - usati(a.doc, a.tipo, y) - q[y]} su ${n} nel ${y}`).join(' e ')}.`;
    } else if (a.tipo === 'RC') {
      if (!tot) return { ...out, no: 'In queste date non si lavora: non serve un recupero.' };
      const o = tot * T.dovuteGiorno(c, d), b = banca(a.doc); out.testo += ` Servono ${ho(o)}, in banca ore ce ne sono ${shm(b)}.`;
      if (b + 1e-6 < o) out.ok.push('banca ore non sufficiente');
    }
    const lim = piu(a.da.slice(0, 7), -1) + '-' + T.pad(c.scadenza); if (oggi() > lim) out.ok.push('oltre il termine');
    if (!a.h) for (let t = Date.parse(a.da); t <= Date.parse(a.a); t += 864e5) { const iso = new Date(t).toISOString().slice(0, 10); if (new Set(assOk().filter(z => z.doc !== a.doc && !z.h && z.da <= iso && iso <= z.a && c.dottori.some(m => m.id === z.doc)).map(z => z.doc)).size >= c.assentiMax) { out.ok.push('troppi assenti il ' + dataIt(iso)); break; } }
    return out;
  }
  function posto(id, m) { // descrizione leggibile di un posto
    const r = id.match(/^R(\d+)-(.)-(\d)$/); if (r) return `${r[3] === '1' ? 'prima' : 'seconda'} reperibilità ${r[2] === 'G' ? 'diurna' : 'notturna'} di ${dataIt(m + '-' + T.pad(r[1]))}`;
    const [d, h, a] = id.split('-'); return a === 'N' ? `notte di ${dataIt(m + '-' + T.pad(d))}` : `${T.ACT[a].toLowerCase()} ${T.HN[h]} di ${dataIt(m + '-' + T.pad(d))}`;
  }
  /* ---------- cambi ---------- */
  const scambia = (x, s1, s2) => { const t = { ...x.turni }, r = { ...x.rep }, o = id => id[0] === 'R' ? r : t, a = o(s1)[s1]; o(s1)[s1] = o(s2)[s2]; o(s2)[s2] = a; return { t, r }; };
  const chiave = e => e.filter(z => z.lvl !== 'buco').map(z => z.d + z.testo);
  const base = (i, x) => new Set(chiave(T.verifica(i, x.turni, x.rep)));
  const cambioValido = (i, x, s1, s2, b) => { const n = scambia(x, s1, s2); return chiave(T.verifica(i, n.t, n.r)).every(z => b.has(z)); };
  const chi = (x, id) => (id[0] === 'R' ? x.rep : x.turni || {})[id];
  const giornoDi = id => +String(id).match(/\d+/)[0];
  function mieiPosti(m, id) {
    const x = mese(m), i = input(m), L = [];
    for (const s of T.posti(i)) if ((x.turni || {})[s.id] === id) L.push({ ...s, k: s.act });
    for (const r of T.postiRep(i)) if ((x.rep || {})[r.id] === id) L.push({ ...r, k: 'R' });
    return L.sort((a, b) => a.d - b.d);
  }
  function scambi(m, me, s1) { // turni dei colleghi che si possono avere in cambio di s1
    const x = mese(m), i = input(m), b = base(i, x), R = s1[0] === 'R', t = oggi(), out = [];
    for (const d of i.cfg.dottori) if (d.id !== me && cfg().dottori.some(z => z.id === d.id)) for (const s of mieiPosti(m, d.id))
      if ((s.k === 'R') === R && s.act !== 'SUP' && m + '-' + T.pad(s.d) >= t && !(R && s.d === giornoDi(s1) && s.r === +s1.slice(-1)) && !(!R && s1.startsWith(`${s.d}-${s.h}-${s.act}-`)) && cambioValido(i, x, s1, s.id, b)) out.push({ doc: d.id, id: s.id });
    return out;
  }

  /* ---------- operazioni: (chi, argomenti) => { w: [[collezione, id, valore|null]], n: [[medici, testo]], m: messaggio } ---------- */
  const soloCapo = me => capo(me) || no('Può farlo solo un amministratore.');
  const presente = (coll, id) => { const v = typeof id === 'string' && ha(leggi()[coll], id) && leggi()[coll][id]; return v ? clone(v) : no('La richiesta non c\'è più: qualcuno l\'ha già gestita.'); };
  const conMese = (ym, f) => { if (!MESE.test(ym)) no('Mese non valido.'); const x = clone(mese(ym)); f(x); x.v = (x.v || 0) + 1; return ['mesi', ym, x]; };
  // regole e medici con cui il mese è stato fatto: chi è uscito dall'elenco non c'è, chi è entrato dopo solo se ha un turno
  function istantanea(x) { const o = cfg(), c = x.cfg ? T.norma(x.cfg) : clone(o), usa = new Set([...Object.values(x.turni || {}), ...Object.values(x.rep || {})]); c.dottori = o.dottori.filter(d => usa.has(d.id) || c.dottori.some(z => z.id === d.id)); delete c.usciti; return c; }
  const OP = {
    config(me, { c }) {
      soloCapo(me); const o = cfg(), n = T.norma(c), ids = d => d.map(z => z.id).sort().join();
      if (ids(o.dottori) !== ids(n.dottori) || ids(o.usciti || []) !== ids(n.usciti || [])) no('L\'elenco dei medici si cambia dalla pagina Medici. Ricarica e riprova.');
      n.amministratori = o.amministratori || [o.responsabile]; n.responsabile = o.responsabile;
      for (const d of n.dottori) { d.nome = nome(d.id); for (const k of ['ore', 'ferie', 'soppresse', 'radio', 'saldo']) if (!isFinite(d[k])) no('Controlla i numeri: ce n\'è uno non valido.'); }
      return { w: [['config', 'main', n]] };
    },
    mese(me, { ym, x }) { // salvataggio di una bozza o di una correzione a mano
      soloCapo(me); if (!x || typeof x !== 'object') no('Mese non valido.');
      if ((x.v || 0) !== (mese(ym).v || 0)) no('Questo mese è stato modificato da un altro dispositivo. Ora vedi la versione aggiornata: ripeti la modifica.');
      return { w: [conMese(ym, y => { for (const k of ['notti', 'sabatiSO', 'sedute', 'turni', 'rep', 'blocchi', 'cfg', 'generato']) if (x[k] !== undefined) y[k] = x[k]; y.stato = x.stato === 'pubblicato' && mese(ym).stato === 'pubblicato' ? 'pubblicato' : Object.keys(y.turni || {}).length ? 'bozza' : 'vuoto'; })] };
    },
    pubblica(me, { ym }) { soloCapo(me); if (!Object.keys(mese(ym).turni || {}).length) no('Prima genera il turno.'); return { w: [conMese(ym, x => { x.stato = 'pubblicato'; x.cfg = istantanea(x); })], n: [[cfg().dottori.map(d => d.id), `È stato pubblicato il turno di ${nomeMese(ym)}.`]], m: 'Pubblicato' }; },
    riapri(me, { ym }) { soloCapo(me); return { w: [conMese(ym, x => { x.stato = 'bozza'; })], m: 'Riportato in bozza: i colleghi non lo vedono più' }; },
    assenza(me, { a }) {
      const C = capo(me), v = { doc: C ? a.doc : me, tipo: a.tipo, da: a.da, a: a.a, h: a.h || '', stato: 'ok', at: Date.now() }, e = vaglia(v); if (e.no) no(e.no);
      if (C || !e.ok.length) return { w: [['assenze', uid(), v]], m: 'Assenza inserita' };
      v.stato = 'attesa'; v.perche = e.ok.join(', ');
      return { w: [['assenze', uid(), v]], n: [[admin(), `${nome(me)} chiede ${T.KINDS[v.tipo].nome.toLowerCase()} dal ${dataIt(v.da)} al ${dataIt(v.a)}: ${v.perche}.`]], m: 'Inviata: serve l\'ok di un amministratore' };
    },
    'assenza-togli'(me, { id }) {
      const a = presente('assenze', id); if (!capo(me)) {
        if (a.doc !== me) no('Puoi togliere solo le tue assenze.');
        if (a.stato === 'ok' && (a.da < oggi() || mese(a.da.slice(0, 7)).stato === 'pubblicato' || mese(a.a.slice(0, 7)).stato === 'pubblicato')) no('Il turno di quei giorni è già pubblicato: chiedi a un amministratore di toglierla.');
      }
      return { w: [['assenze', id, null]], m: 'Assenza tolta' };
    },
    'assenza-esito'(me, { id, si }) { soloCapo(me); const a = presente('assenze', id); if (a.stato !== 'attesa') no('Questa richiesta ha già una risposta.'); a.stato = si ? 'ok' : 'no'; return { w: [['assenze', id, a]], n: [[[a.doc], `${T.KINDS[a.tipo].nome} dal ${dataIt(a.da)} al ${dataIt(a.a)}: ${si ? 'approvata' : 'non approvata'}.`]], m: si ? 'Approvata' : 'Rifiutata' }; },
    'cambio-chiedi'(me, { ym, s1, s2 }) {
      if (!MESE.test(ym) || mese(ym).stato !== 'pubblicato') no('Si possono scambiare solo turni pubblicati.');
      const x = mese(ym); if (typeof s1 !== 'string' || typeof s2 !== 'string' || !ha(s1[0] === 'R' ? x.rep : x.turni, s1) || chi(x, s1) !== me) no('Puoi cedere solo un turno tuo.');
      if (ym + '-' + T.pad(giornoDi(s1)) < oggi()) no('Questo turno è già passato.');
      if (Object.values(leggi().cambi).some(s => s.ym === ym && ['attesa', 'accettato'].includes(s.stato) && [s.s1, s.s2].includes(s1))) no('Per questo turno c\'è già una richiesta in corso. Ritirala prima di farne un\'altra.');
      const z = scambi(ym, me, s1).find(z => z.id === s2) || no('Questo scambio non rispetta le regole o non è più disponibile.');
      return { w: [['cambi', uid(), { ym, da: me, a: z.doc, s1, s2, stato: 'attesa', at: Date.now() }]], n: [[[z.doc], `${nome(me)} ti propone un cambio: ti cede ${posto(s1, ym)} e prende ${posto(s2, ym)}.`]], m: 'Richiesta inviata a ' + nome(z.doc) };
    },
    'cambio-risposta'(me, { id, si }) {
      const s = presente('cambi', id); if (s.a !== me) no('Può rispondere solo il collega a cui è rivolta la richiesta.'); if (s.stato !== 'attesa') no('Questa richiesta ha già una risposta.');
      s.stato = si ? 'accettato' : 'no';
      return { w: [['cambi', id, s]], n: [si ? [admin(), `Cambio da approvare tra ${nome(s.da)} e ${nome(s.a)}: ${posto(s.s1, s.ym)} con ${posto(s.s2, s.ym)}.`] : [[s.da], `${nome(me)} non accetta il cambio di ${posto(s.s1, s.ym)}. Il turno resta com'era: puoi proporre un altro scambio.`]], m: si ? 'Accettato: ora serve l\'ok di un amministratore' : 'Rifiutato' };
    },
    'cambio-ritira'(me, { id }) { const s = presente('cambi', id); if (s.da !== me) no('Può ritirarla solo chi l\'ha inviata.'); if (!['attesa', 'accettato'].includes(s.stato)) no('Questa richiesta è già chiusa.'); s.stato = 'no'; return { w: [['cambi', id, s]], n: [[[s.a], `${nome(me)} ha ritirato la richiesta di cambio per ${posto(s.s2, s.ym)}.`]], m: 'Richiesta ritirata' }; },
    'cambio-esito'(me, { id, si }) {
      soloCapo(me); const s = presente('cambi', id); if (s.stato !== 'accettato') no('Prima serve il sì del collega.');
      if (!si) { s.stato = 'no'; return { w: [['cambi', id, s]], n: [[[s.da, s.a], `Un amministratore non ha approvato il cambio tra ${nome(s.da)} e ${nome(s.a)}. Il turno resta com'era.`]], m: 'Rifiutato' }; }
      const x = mese(s.ym), i = input(s.ym);
      if (chi(x, s.s1) !== s.da || chi(x, s.s2) !== s.a) no('Il turno è cambiato nel frattempo: il cambio non vale più. Rifiutalo.');
      if (!cambioValido(i, x, s.s1, s.s2, base(i, x))) no('Il cambio ora violerebbe una regola. Rifiutalo.');
      const n = scambia(x, s.s1, s.s2); s.stato = 'fatto';
      return { w: [conMese(s.ym, y => { y.turni = n.t; y.rep = n.r; y.blocchi = { ...y.blocchi, [s.s1]: s.a, [s.s2]: s.da }; }), ['cambi', id, s]], n: [[[s.da, s.a], `Cambio approvato: ${nome(s.a)} fa ${posto(s.s1, s.ym)}, ${nome(s.da)} fa ${posto(s.s2, s.ym)}.`]], m: 'Cambio applicato al turno' };
    },
    letti(me, { ids }) { return { w: (Array.isArray(ids) ? ids : []).slice(0, 200).filter(id => ha(leggi().avvisi, id) && leggi().avvisi[id].a === me).map(id => ['avvisi', id, { ...leggi().avvisi[id], letto: true }]) }; },
    profilo(me, { p }) { // ognuno scrive soltanto il proprio
      if (!cfg().dottori.some(d => d.id === me)) no('Profilo non trovato.');
      const foto = p.foto === undefined ? (leggi().profili[me] || {}).foto || '' : String(p.foto || ''), telefono = testo(p.telefono, 25, 'Telefono'), email = testo(p.email, 120, 'Email');
      if (p.foto && (foto.length > 40000 || !/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/]+=*$/.test(foto))) no('La foto non è valida: scegli un\'immagine JPG o PNG.');
      if (telefono && !/^\+?[\d ().\/-]{5,}$/.test(telefono)) no('Controlla il numero di telefono.');
      if (email && !/^[^\s@<>"']+@[^\s@<>"']+\.[^\s@<>"']+$/.test(email)) no('Controlla l\'indirizzo email.');
      return { w: [['profili', me, { foto, telefono, email, qualifica: testo(p.qualifica, 60, 'Qualifica'), nomeProprio: testo(p.nomeProprio, 40, 'Nome'), visibile: !!p.visibile, mail: p.mail !== false }]], m: 'Profilo salvato' };
    },
    'medico-aggiungi'(me, { d }) {
      soloCapo(me); const c = cfg(), n = nomeLibero(d.nome), ore = +d.ore; if (!(ore > 0 && ore <= 48)) no('Le ore a settimana vanno da 1 a 48.');
      const b = n.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '') || 'medico'; let id = b, k = 2; while (tutti().some(z => z.id === id)) id = b + k++;
      c.dottori.push({ id, nome: n, ore, notti: !!d.notti, repNotte: !!d.repNotte, prima: !!d.prima, sola: !!d.sola, saldo: 0 });
      return { w: [['config', 'main', c]], m: `${n} è in elenco. Entra nei turni dalla prossima generazione.`, id };
    },
    'medico-nome'(me, { id, nome: v }) { soloCapo(me); const c = cfg(), d = c.dottori.concat(c.usciti || []).find(z => z.id === id) || no('Medico non trovato.'); d.nome = nomeLibero(v, id); return { w: [['config', 'main', c]], m: 'Nome cambiato in tutti i turni' }; },
    'medico-togli'(me, { id }) {
      soloCapo(me); const c = cfg(), k = c.dottori.findIndex(z => z.id === id); if (k < 0) no('Medico non trovato.');
      if (capo(id)) no('È un amministratore: prima togligli questo ruolo.'); if (c.dottori.length < 3) no('Servono almeno due medici in elenco.');
      const [d] = c.dottori.splice(k, 1), w = [['config', 'main', c]]; c.usciti = [...(c.usciti || []), { ...d, uscito: oggi() }];
      for (const ym in leggi().mesi) if (mese(ym).stato !== 'pubblicato') { const x = mese(ym); if ([x.turni, x.rep, x.blocchi].some(o => Object.values(o || {}).includes(id)) || (x.notti || []).some(n => n.doc === id)) w.push(conMese(ym, y => { for (const o of [y.turni, y.rep, y.blocchi]) for (const s in o || {}) if (o[s] === id) delete o[s]; for (const n of y.notti || []) if (n.doc === id) n.doc = null; })); }
      for (const [s, v] of Object.entries(leggi().cambi)) if ((v.da === id || v.a === id) && ['attesa', 'accettato'].includes(v.stato)) w.push(['cambi', s, { ...v, stato: 'no' }]);
      if (leggi().profili[id]) w.push(['profili', id, null]);
      return { w, m: `${d.nome} non è più in elenco. Lo storico dei suoi turni resta.` };
    },
    amministratore(me, { id, si }) {
      soloCapo(me); const c = cfg(); if (!c.dottori.some(d => d.id === id)) no('Medico non trovato.');
      const s = new Set(admin()); if (si) s.add(id); else s.delete(id); if (!s.size) no('Serve almeno un amministratore.');
      c.amministratori = [...s]; c.responsabile = c.amministratori[0];
      return { w: [['config', 'main', c]], n: [[[id], si ? `${nome(me)} ti ha nominato amministratore dei turni.` : `${nome(me)} ti ha tolto il ruolo di amministratore.`]], m: si ? `${nome(id)} ora è amministratore` : `${nome(id)} non è più amministratore` };
    },
    'medico-riattiva'(me, { id }) { soloCapo(me); const c = cfg(), k = (c.usciti || []).findIndex(z => z.id === id); if (k < 0) no('Medico non trovato.'); const [d] = c.usciti.splice(k, 1); nomeLibero(d.nome, id); delete d.uscito; c.dottori.push(d); return { w: [['config', 'main', c]], m: `${d.nome} è di nuovo in elenco` }; }
  };
  function nomeLibero(v, id) { const n = testo(v, 40, 'Nome'); if (n.length < 2 || !/^[\p{L}][\p{L} .'’-]*$/u.test(n)) no('Scrivi un nome valido, almeno due lettere.'); if (cfg().dottori.some(d => d.id !== id && d.nome.toLowerCase() === n.toLowerCase())) no('C\'è già un medico con questo nome: aggiungi l\'iniziale.'); return n; }

  function esegui(me, op, arg) { // applica i controlli e restituisce le scritture, avvisi compresi
    if (!ha(OP, op)) no('Operazione non prevista.');
    const r = OP[op](me, arg || {}), w = r.w.slice(), attivi = new Set(cfg().dottori.map(d => d.id));
    for (const [ids, t] of r.n || []) for (const a of new Set(ids)) if (a !== me || op === 'cambio-esito' || op === 'pubblica') if (attivi.has(a)) w.push(['avvisi', uid(), { a, testo: t, at: Date.now(), letto: false }]);
    return { w, m: r.m || '', id: r.id };
  }
  /* ciò che una persona può vedere. I colleghi sanno che uno è assente, mai il motivo. */
  function vista(me) {
    const D = leggi(), C = capo(me), sel = (o, f) => Object.fromEntries(Object.entries(o).filter(([, v]) => f(v)));
    return {
      config: D.config,
      mesi: C ? D.mesi : sel(D.mesi, x => x.stato === 'pubblicato'),
      assenze: C ? D.assenze : Object.fromEntries(Object.entries(D.assenze).filter(([, a]) => a.doc === me || a.stato === 'ok' || !a.stato).map(([k, a]) => [k, a.doc === me ? a : coperta(a)])),
      cambi: C ? D.cambi : sel(D.cambi, s => s.da === me || s.a === me),
      avvisi: sel(D.avvisi, a => a.a === me),
      profili: Object.fromEntries(Object.entries(D.profili).map(([k, p]) => [k, k === me ? p : { foto: p.foto, qualifica: p.qualifica, nomeProprio: p.nomeProprio, visibile: p.visibile, ...(p.visibile ? { telefono: p.telefono, email: p.email } : {}) }]))
    };
  }
  const coperta = a => ({ doc: a.doc, da: a.da, a: a.a, h: a.h || '', stato: 'ok', tipo: ['X', 'AS', 'AR'].includes(a.tipo) ? a.tipo : a.tipo === 'RC' ? 'AR' : 'AS' });
  return { admin, cfg, tutti, nome, capo, mese, assOk, input, storico, usati, banca, err, vaglia, posto, mieiPosti, scambi, esegui, vista, coperta };
}
root.iTurniLogica = { Logica, Rifiuto, COLL, piu, nomeMese, dataIt, uid, hm, ho, shm, clone, spettanza, oggiRoma, MESI, GG, VUOTO };
if (typeof module !== 'undefined') module.exports = root.iTurniLogica;
})(typeof window !== 'undefined' ? window : globalThis);
