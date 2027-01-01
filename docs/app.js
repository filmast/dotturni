{
'use strict';
const T = Turni, G$ = iTurniLogica, $ = s => document.querySelector(s), E = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const { piu, nomeMese, dataIt, hm, ho, shm, clone, spettanza, GG, MESI } = G$, SITO = 'sito' in document.documentElement.dataset;
const COD = { 'Day Surgery': 'DS' }, cod = t => E(COD[t] || t.slice(0, 3));
const SIG = { AS: 'A', AR: 'A' }, LET = { REP: 'Rep', AMB: 'Amb', SO: 'SO', SUP: 'Sup', N: 'N' };
const memo = { get(k) { try { return localStorage.getItem('iturni-' + k); } catch { return null; } }, set(k, v) { try { localStorage.setItem('iturni-' + k, v); } catch {} } };
const oggi = () => { const d = new Date(); return d.getFullYear() + '-' + T.pad(d.getMonth() + 1) + '-' + T.pad(d.getDate()); };
const sho = v => shm(v) + (Math.round(v * 60) % 60 ? '' : ' ore');

/* ---------- archivio: db condiviso se c'è, altrimenti questo browser ---------- */
const COLL = G$.COLL, dati = Object.fromEntries(COLL.map(c => [c, {}]));
let db = null, pronto = false, giro = 0, vis = null, visK = '';
const L = G$.Logica(() => dati, oggi), V = G$.Logica(() => { const k = giro + '|' + io(); if (k !== visK) { vis = L.vista(io()); visK = k; } return vis; }, oggi); // V: quello che la persona può vedere
const coda = {};
function scrivi(c, id, v) { // versione di prova: archivio dell'artifact o di questo browser
  giro++; if (v) dati[c][id] = clone(v); else delete dati[c][id];
  if (!db) { memo.set('dati', JSON.stringify(dati)); return Promise.resolve(); }
  const k = c + '/' + id, r = db.doc(k), va = v && clone(v);
  const p = (coda[k] || Promise.resolve()).catch(() => {}).then(() => va ? r.set(va) : r.delete());
  coda[k] = p;
  return p.catch(e => { stato('Non salvato: ' + (e.code === 'invalid_argument' ? 'non hai il permesso di modificare i dati.' : 'il servizio non risponde. Riprova.'), 1); throw e; });
}
/* ogni modifica passa da qui: prima le regole, poi il salvataggio. Sul sito decide il server. */
let filo = Promise.resolve(), inVolo = 0;
async function fai(op, arg = {}, zitto) {
  if (!pronto) throw new G$.Rifiuto('Dati non ancora caricati: riprova tra poco.');
  arg = clone(arg); const r = L.esegui(io(), op, arg);
  if (!SITO) { await Promise.all(r.w.map(z => scrivi(...z))); if (r.m && !zitto) toast(r.m); return r; }
  for (const [c, id, v] of r.w) if (v) dati[c][id] = clone(v); else delete dati[c][id]; giro++; inVolo++;
  const p = filo.catch(() => {}).then(() => api({ op, arg })); filo = p;
  try { const o = await p; inVolo--; if (!inVolo) ricevi(o.stato); if (o.m && !zitto) toast(o.m); return o; } catch (e) { inVolo--; if (!inVolo && e.http !== 401) await aggiorna(1).catch(() => {}); throw e; }
}
/* ---------- sito: dialogo col server ---------- */
let sess = {}, porta = '', legge = {};
async function api(b) {
  let r; try { r = await fetch(window.API, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ ...b, token: memo.get('tok') || '' }) }); } catch { throw new G$.Rifiuto('Il servizio non si raggiunge. Controlla la connessione e riprova.'); }
  const o = await r.json().catch(() => ({ errore: 'Il servizio non risponde. Riprova tra poco.', http: 500 }));
  if (o.errore) { if (o.http === 401) { memo.set('tok', ''); if (pronto) { pronto = false; porta = 'entra'; accesso(); } } throw Object.assign(new G$.Rifiuto(o.errore), { http: o.http }); }
  return o;
}
const FOTO = (() => { try { return JSON.parse(memo.get('foto') || '{}'); } catch { return {}; } })(); // h:impronta -> immagine, scaricata una volta sola
function ricevi(o) {
  if (!o || !o.dati) return; const manca = [];
  for (const [id, p] of Object.entries(o.dati.profili)) if (p.foto) { if (FOTO[p.foto]) p.foto = FOTO[p.foto]; else { manca.push([id, p.foto]); p.foto = ''; } }
  segnaAgg(1); Object.assign(dati, o.dati); sess = o; giro++; pronto = true; document.body.classList.remove('fuori');
  if (manca.length) api({ op: 'foto', ids: manca.map(z => z[0]) }).then(r => { const usate = new Set(Object.values(dati.profili).map(p => p.foto)); for (const k in FOTO) if (!usate.has(FOTO[k])) delete FOTO[k]; for (const [id, k] of manca) { FOTO[k] = r.foto[id]; if (dati.profili[id] && !dati.profili[id].foto) dati.profili[id].foto = r.foto[id]; } giro++; memo.set('foto', JSON.stringify(FOTO)); pianifica(); }).catch(() => {});
}
async function aggiorna(tutto) { if (inVolo) return; const o = await api({ op: 'stato', rev: tutto ? 0 : sess.rev }); segnaAgg(1); if (!o.uguale && !inVolo) { ricevi(o); pianifica(); } }
async function avvia() {
  if (SITO) {
    const k = location.hash.match(/^#codice=(\w+)\.(\d{6})$/); if (!window.API) { porta = 'spento'; return accesso(); }
    api({ op: 'apertura' }).then(o => { legge = o; if (tab === 'privacy') disegnaPrivacy(); }).catch(() => {});
    if (k) { sess.id = k[1]; sess.cod = k[2]; porta = 'link'; return accesso(); }
    if (!memo.get('tok')) { porta = location.hash === '#registrati' ? 'registra' : 'entra'; return accesso(); }
    try { ricevi(await api({ op: 'stato' })); stato(''); disegna(); } catch (e) { if (!pronto) { porta = 'entra'; accesso(e.http === 401 ? '' : e.message); } }
    return;
  }
  try { db = window.claude && claude.use ? await claude.use('db') : null; } catch { db = null; }
  if (!db) {
    try { Object.assign(dati, JSON.parse(memo.get('dati') || '{}')); } catch {}
    giro++; pronto = true; stato(window.claude ? "Archivio condiviso non disponibile (accedi a Claude): quello che fai resta solo in questo browser." : 'I dati restano in questo browser.'); disegna(); return;
  }
  const arr = new Set(), t = setTimeout(() => stato('I dati non arrivano ancora. Continuo a provare.', 1), 10000);
  for (const c of COLL) db.collection(c).onSnapshot(s => {
    dati[c] = Object.fromEntries(s.docs.map(d => [d.id, d.data()])); giro++; if (!s.metadata.fromCache) segnaAgg(1);
    if (!s.metadata.fromCache) { arr.add(c); if (arr.size === COLL.length && !pronto) { pronto = true; clearTimeout(t); stato(''); } }
    if (pronto) pianifica();
  }, () => { clearTimeout(t); pronto = false; stato("Collegamento all'archivio perso. Ricarica la pagina.", 1); });
}
if (SITO) { setInterval(() => { if (pronto && !document.hidden) aggiorna().catch(() => segnaAgg(0)); }, 60000); document.addEventListener('visibilitychange', () => { if (pronto && !document.hidden) aggiorna().catch(() => segnaAgg(0)); }); }
let att; const pianifica = () => { clearTimeout(att); att = setTimeout(() => { if (generando || $('#dlg').open || (document.activeElement && document.activeElement.matches('main input,main select'))) return att = setTimeout(pianifica, 800); disegna(); }, 60); };

/* ---------- lettura dati ---------- */
let ym = piu(oggi().slice(0, 7), 1), ymScelto = false, tab = 'oggi', generando = 0;
const cfg = () => L.cfg();
const io = () => { if (SITO) return sess.io; const c = L.cfg(), v = memo.get('io'); return c.dottori.some(d => d.id === v) ? v : L.admin()[0]; };
const capo = () => L.capo(io());
const { nome, mese, input, storico, usati, banca, err, vaglia, posto, mieiPosti, scambi } = V;
const prof = id => (V.vista(io()).profili || {})[id] || {};
const viso = (id, k = '') => { const f = prof(id).foto, n = nome(id); return `<span class="viso ${k}" aria-hidden="true">${f ? `<img src="${E(f)}" alt="">` : E(n.slice(0, 2))}</span>`; };

/* ---------- interfaccia ---------- */
const stato = (t, r) => { const e = $('#stato'); e.textContent = t; e.className = 'in' + (r ? ' err' : ''); };
let tt; const TOAST = $('#toast'), toast = (t, lungo) => { const e = TOAST, d = $('#dlg'); (d.open ? d : document.body).append(e); e.textContent = t; e.classList.add('on'); clearTimeout(tt); tt = setTimeout(() => e.classList.remove('on'), lungo ? 6000 : 3200); };
const prova = f => async (...a) => { try { await f(...a); } catch (e) { if (e instanceof G$.Rifiuto) { toast(e.message, 1); return disegna(); } console.error(e); if (!$('#stato').classList.contains('err')) toast('Operazione non riuscita. Riprova.'); } };
function disegna() {
  if (!pronto) return;
  if (!ymScelto) { const m = oggi().slice(0, 7); ym = mese(m).stato === 'pubblicato' ? m : piu(m, 1); ymScelto = true; } // si apre sempre sul mese che serve adesso
  const c = cfg(), me = io(), C = capo();
  const ap = tab === 'regole' && [...document.querySelectorAll('#main details')].map(e => e.open), sx = [...document.querySelectorAll('.cal,.striscia')].map(e => [e.className, e.scrollLeft]);
  $('#mese').textContent = nomeMese(ym); $('#io-viso').innerHTML = viso(me); $('#io-nome').textContent = nome(me); $('#prova').hidden = SITO; $('#nav-regole').hidden = !C;
  $('#io').innerHTML = c.dottori.map(d => `<option value="${E(d.id)}"${d.id === me ? ' selected' : ''}>${E(d.nome)}${L.capo(d.id) ? ' (amministratore)' : ''}</option>`).join('');
  document.querySelector('.testa').hidden = ['oggi', 'regole', 'guida', 'profilo', 'privacy'].includes(tab) || tab === 'medici' && !collega;
  $('#nav').textContent = Object.values(dati.avvisi).filter(a => a.a === me && !a.letto).length || ''; const nd = decisioni().length; $('#dafare').textContent = nd || ''; $('#dafare').setAttribute('aria-label', nd ? nd + ' da decidere' : '');
  document.querySelectorAll('nav a').forEach(a => a.hash === '#' + tab ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current'));
  $('#main').innerHTML = ({ oggi: vOggi, turno: vTurno, miei: vMiei, richieste: vRichieste, equita: vEquita, regole: vRegole, guida: vGuida, privacy: vPrivacy, medici: vMedici, profilo: vProfilo })[tab]();
  if (ap && ap.length === 6) document.querySelectorAll('#main details').forEach((e, k) => e.open = ap[k]);
  conto();
  for (const [k, x] of sx) { const e = [...document.querySelectorAll('.cal,.striscia')].find(e => e.className === k); if (e) e.scrollLeft = x; }
  const g = document.querySelector('.striscia [aria-pressed=true]'); if (g && nuovoG) { const p = g.parentNode; p.scrollLeft = g.offsetLeft - p.offsetLeft - p.clientWidth / 2 + 26; nuovoG = false; }
}
/* ---------- Oggi: che cosa succede, che cosa aspetta me, a che punto è il resto ---------- */
let ultimo = 0, guasto = false;
const segnaAgg = ok => { if (ok) { ultimo = Date.now(); guasto = false; } else guasto = true; const e = $('#agg'); if (e) { e.textContent = testoAgg(); e.classList.toggle('err', guasto); } };
const ore2 = t => new Date(t).toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' });
const testoAgg = () => !ultimo ? '' : guasto ? `Non riesco ad aggiornare: vedi i dati delle ${ore2(ultimo)}. Riprovo da solo.` : `Dati aggiornati alle ${ore2(ultimo)}.`;
const mm = m => MESI[+m.slice(5) - 1], isoDi = (m, d) => m + '-' + T.pad(d), sposta = (iso, n) => new Date(Date.parse(iso) + n * 864e5).toISOString().slice(0, 10);
const rel = iso => iso === oggi() ? 'Oggi' : iso === sposta(oggi(), 1) ? 'Domani' : dataIt(iso);
const fascia = s => s.k === 'R' ? s.t === 'G' ? [8, 20] : [20, 32] : s.k === 'N' ? [20, 32] : s.h === 'M' ? [8, 14] : [14, 20], orario = s => fascia(s).map(h => h % 24).join('-');
const cosa = s => s.k === 'R' ? `${s.r === 1 ? 'Prima' : 'Seconda'} reperibilità` : s.k === 'N' ? 'Notte' : T.ACT[s.act] + (s.tipo ? ', ' + E(s.tipo) : '');
const elenco = a => a.length < 2 ? a.join('') : a.slice(0, -1).join(', ') + ' e ' + a[a.length - 1];
const quanti = (n, uno, molti) => n === 1 ? uno : `${n} ${molti}`;
function futuri(me) { // turni pubblicati ancora da finire, compresa la notte iniziata ieri
  const m0 = oggi().slice(0, 7), out = [], ora = new Date();
  for (const m of [piu(m0, -1), m0, piu(m0, 1), piu(m0, 2)]) if (mese(m).stato === 'pubblicato') for (const s of mieiPosti(m, me)) {
    const iso = isoDi(m, s.d); if (iso < sposta(oggi(), -1)) continue; const [a, b] = fascia(s), q = h => { const [y, z, g] = iso.split('-').map(Number); return new Date(y, z - 1, g, h); };
    if (q(b) > ora) out.push({ s, m, iso, inizio: q(a), corso: q(a) <= ora });
  }
  return out.sort((x, y) => x.inizio - y.inizio);
}
function decisioni() { // solo ciò che si ferma senza una risposta di chi guarda
  const me = io(), C = capo(), out = [];
  for (const [id, s] of Object.entries(dati.cambi)) {
    const t = `${E(nome(s.da))} cede ${E(posto(s.s1, s.ym))} e prende ${E(posto(s.s2, s.ym))} da ${E(nome(s.a))}.`;
    if (s.stato === 'attesa' && s.a === me) out.push({ at: s.at, t: `<b>${E(nome(s.da))} ti propone un cambio</b><br>Tu fai ${E(posto(s.s1, s.ym))}, ${E(nome(s.da))} fa ${E(posto(s.s2, s.ym))}.`, b: btnCambio(id, 'accetta', 'Accetta', 'rifiuta') });
    if (s.stato === 'accettato' && C) out.push({ at: s.at, t: `<b>Cambio tra ${E(nome(s.da))} e ${E(nome(s.a))}</b><br>${t} Sono d'accordo tutti e due.`, b: btnCambio(id, 'approva', 'Approva', 'disapprova') });
  }
  if (C) for (const [id, a] of Object.entries(dati.assenze)) if (a.stato === 'attesa') out.push({ at: a.at, t: `<b>${E(nome(a.doc))}, ${T.KINDS[a.tipo].nome.toLowerCase()}</b><br>${periodo(a)}. Serve il tuo ok: ${E(a.perche)}.${mese(a.da.slice(0, 7)).stato === 'pubblicato' ? ' <span class="err">Il turno è già pubblicato: se approvi, controlla i posti scoperti.</span>' : ''}`, b: `<button class="sm pri" data-a="assok" data-id="${E(id)}">Approva</button><button class="sm" data-a="assno" data-id="${E(id)}">Rifiuta</button>` });
  if (C) for (const u of sess.inAttesa || []) out.push({ at: 0, t: `<b>${E(u.modulo.nomeProprio)} ${E(u.modulo.cognome)} chiede di entrare</b><br>${E(u.email)}`, b: '<a class="bt sm" href="#medici">Verifica</a>' });
  return out.sort((x, y) => x.at - y.at);
}
const periodo = a => a.a === a.da ? dataIt(a.da) + (a.h ? ', ' + T.HN[a.h] : '') : `dal ${dataIt(a.da)} al ${dataIt(a.a)}`;
const passi = P => `<ol class="passi">${P.map(([t, k]) => `<li class="${k}"${k === 'ora' ? ' aria-current="step"' : ''}>${t}</li>`).join('')}</ol>`;
const passiCambio = s => passi([['Inviata', 'ok'], [s.stato === 'attesa' ? `Aspetta ${E(nome(s.a))}` : `Sì di ${E(nome(s.a))}`, s.stato === 'attesa' ? 'ora' : 'ok'], [s.stato === 'accettato' ? 'Aspetta un amministratore' : 'Ok di un amministratore', s.stato === 'accettato' ? 'ora' : '']]);
function inCorso(me) {
  const a = Object.entries(dati.cambi).filter(([, s]) => (s.da === me || s.a === me && s.stato === 'accettato') && ['attesa', 'accettato'].includes(s.stato)).map(([id, s]) => `<li><div class="g"><b>${s.da === me ? `Cedi ${E(posto(s.s1, s.ym))}, prendi ${E(posto(s.s2, s.ym))}` : `Prendi ${E(posto(s.s1, s.ym))}, cedi ${E(posto(s.s2, s.ym))}`}</b>${passiCambio(s)}</div>${s.da === me ? `<button class="sm" data-a="ritira" data-id="${E(id)}">Ritira</button>` : ''}</li>`);
  const b = Object.entries(dati.assenze).filter(([, z]) => z.doc === me && z.stato === 'attesa').map(([id, z]) => `<li><div class="g"><b>${T.KINDS[z.tipo].nome}, ${periodo(z)}</b>${passi([['Inviata', 'ok'], ['Aspetta un amministratore', 'ora']])}</div><button class="sm" data-a="delass" data-id="${E(id)}">Ritira</button></li>`);
  return a.concat(b);
}
const dove = a => { const m = a.testo.match(/pubblicato il turno di (\p{L}+) (\d{4})/u); return m ? ['miei', m[2] + '-' + T.pad(MESI.indexOf(m[1]) + 1)] : /amministratore dei turni|ruolo di amministratore/.test(a.testo) ? ['oggi', ''] : ['richieste', '']; };
const vAvviso = ([id, a]) => { const [h, m] = dove(a); return `<li><button class="avviso g" data-a="apri-avviso" data-id="${E(id)}" data-h="${h}" data-m="${m}">${a.letto ? '' : '<b>Nuovo.</b> '}${E(a.testo)}<small>${new Date(a.at).toLocaleString('it-IT', { dateStyle: 'medium', timeStyle: 'short' })}</small></button></li>`; };
function vMeseCapo(m) { // a che punto è un mese e qual è la prossima mossa
  const x = mese(m), pieno = Object.keys(x.turni || {}).length, pub = x.stato === 'pubblicato', lim = isoDi(piu(m, -1), cfg().scadenza), aperto = oggi() <= lim, corr = m === oggi().slice(0, 7), e = pieno ? err(m).filter(z => !z.d || isoDi(m, z.d) >= oggi()) : [], b = e.filter(z => z.lvl === 'buco').length, r = e.filter(z => z.lvl === 'err').length, nt = (x.notti || []).length;
  const att = Object.values(dati.assenze).filter(a => a.stato === 'attesa' && a.da.slice(0, 7) <= m && a.a.slice(0, 7) >= m).length, chiedono = new Set(Object.values(dati.assenze).filter(a => a.stato !== 'no' && a.da.slice(0, 7) <= m && a.a.slice(0, 7) >= m).map(a => a.doc)).size;
  const P = [[`Assenze: ${chiedono} medici su ${cfg().dottori.length} ne hanno inserite${att ? `, <b class="err">${att} da decidere</b>` : ''}. ${aperto ? `C'è tempo fino a ${dataIt(lim)}` : `Termine chiuso ${dataIt(lim)}`}`, att ? 'no' : aperto && !pieno ? 'ora' : 'ok'], [nt ? `Notti: ${nt} date inserite` : 'Notti: date da inserire', nt ? 'ok' : 'no'], [pieno ? 'Turno generato' : 'Turno da generare', pieno ? 'ok' : '']];
  if (pieno) P.push([b || r ? `<b class="err">${[b && quanti(b, 'Un posto scoperto', 'posti scoperti'), r && quanti(r, 'una regola non rispettata', 'regole non rispettate')].filter(Boolean).join(', ')}</b>${corr ? ' da oggi in poi' : ''}` : corr ? 'Da oggi in poi tutti i posti sono coperti' : 'Tutti i posti coperti, regole rispettate', b || r ? 'no' : 'ok']);
  P.push([pub ? 'Pubblicato, lo vedono tutti' : pieno ? 'Da pubblicare: ora lo vedono solo gli amministratori' : 'Da pubblicare', pub ? 'ok' : '']);
  const vai = (t, k = '') => `<button class="${k}" data-a="vai-mese" data-m="${m}">${t}</button>`;
  const az = !pieno ? vai(nt ? 'Prepara il turno' : 'Inserisci le notti', aperto ? '' : 'pri') : b || r ? vai(b ? b === 1 ? 'Vedi il posto scoperto' : `Vedi i ${b} posti scoperti` : 'Vedi che cosa correggere', 'pri') + (pub ? '' : `<button data-a="pubblica" data-m="${m}">Pubblica così</button>`) : pub ? vai('Apri il turno') : `<button class="pri" data-a="pubblica" data-m="${m}">Pubblica e avvisa tutti</button>` + vai('Rivedi prima');
  return `<section class="stato-mese"><h3>${nomeMese(m)}</h3><ul class="fatti">${P.map(([t, k]) => `<li class="${k}"><span>${t}</span></li>`).join('')}</ul><div class="bar">${az}</div></section>`;
}
function vOggi() {
  const me = io(), C = capo(), t = oggi(), m0 = t.slice(0, 7), F = futuri(me), n = F.find(z => z.s.k !== 'R'), rp = F.find(z => z.s.k === 'R'), D = decisioni(), ic = inCorso(me), d = cfg().dottori.find(z => z.id === me);
  const oggiPub = mese(m0).stato === 'pubblicato', A = V.vista(me).assenze, assente = iso => Object.values(A).find(a => a.doc === me && a.stato !== 'no' && a.stato !== 'attesa' && !a.h && a.da <= iso && iso <= a.a);
  const smonto = iso => { const i = sposta(iso, -1), m = i.slice(0, 7); return mese(m).stato === 'pubblicato' && mese(m).turni[`${+i.slice(8)}-N-N-0`] === me; };
  // prossimo turno
  let testa;
  if (n) { const x = mese(n.m), con = n.s.k === 'N' ? [] : T.posti(input(n.m)).filter(s => s.d === n.s.d && s.h === n.s.h && s.act === n.s.act && x.turni[s.id] && x.turni[s.id] !== me).map(s => E(nome(x.turni[s.id])));
    const libero = !n.corso && n.iso !== t && oggiPub ? assente(t) ? `Oggi sei assente. ` : smonto(t) ? 'Oggi sei in smonto. ' : 'Oggi non hai turni. ' : '';
    testa = `<span>${n.corso ? 'Sei in turno' : libero + 'Prossimo turno'}</span><strong>${n.corso ? `Fino alle ${fascia(n.s)[1] % 24}` : `${rel(n.iso)}, ${orario(n.s)}`}</strong>${barra(n.s)}<b>${cosa(n.s)}</b>${con.length ? `<span>Con ${elenco(con)}</span>` : ''}`; }
  else testa = `<span>Prossimo turno</span><strong class="calmo">${F.length ? 'Solo reperibilità' : 'Nessun turno pubblicato'}</strong><span>${F.length ? '' : `Quando esce il turno${mese(piu(m0, 1)).stato !== 'pubblicato' ? ' di ' + nomeMese(piu(m0, 1)) : ''} lo trovi qui${(dati.profili[me] || {}).mail === false || !SITO ? '' : ' e ricevi un\'email'}.`}</span>`;
  if (rp) testa += `<span class="rp"><i class="tag R${rp.s.r}">${rp.s.r}</i>${rp.corso ? `Sei reperibile fino alle ${fascia(rp.s)[1] % 24}` : `${cosa(rp.s)}: ${rel(rp.iso).toLowerCase()}, ${orario(rp.s)}`}</span>`;
  // sette giorni
  const G = Array.from({ length: 7 }, (_, k) => sposta(t, k)), noti = G.filter(g => mese(g.slice(0, 7)).stato === 'pubblicato');
  const sett = noti.length ? `<h2>I prossimi sette giorni</h2><ul class="sette">${G.map(g => { const p = mese(g.slice(0, 7)).stato === 'pubblicato', S = F.filter(z => z.iso === g).map(z => z.s), a = assente(g); return `<li><b>${rel(g)}</b><span>${S.map(s => `<i class="tag ${s.k === 'R' ? 'R' + s.r : s.k}">${s.k === 'R' ? `Rep. ${s.r}` : cosa(s)}<small>${orario(s)}</small></i>`).join('') || (p ? a ? `<i class="tag ${a.tipo}">${T.KINDS[a.tipo].nome}</i>` : smonto(g) ? '<i class="tag SN">Smonto notte</i>' : '<em>Libero</em>' : '<em>Turno non ancora pubblicato</em>')}</span></li>`; }).join('')}</ul><p><a href="#miei" data-a="mese-mio">Tutto il mese</a></p>` : '';
  // termine delle assenze e conti
  const mt = +t.slice(8) <= cfg().scadenza ? piu(m0, 1) : piu(m0, 2), lt = isoDi(piu(mt, -1), cfg().scadenza), mie = Object.values(A).filter(a => a.doc === me && a.stato !== 'no' && a.da.slice(0, 7) <= mt && a.a.slice(0, 7) >= mt).length;
  const y = +t.slice(0, 4), mc = [m0, piu(m0, 1)].find(m => mese(m).stato === 'pubblicato' && F.some(z => z.m === m)), o = mc && T.stat(input(mc), mese(mc).turni, mese(mc).rep)[me], yf = +mt.slice(0, 4);
  const conti = `<h2>I tuoi conti</h2><dl class="conti">${o ? `<div><dt>Ore di ${mm(mc)}</dt><dd>${hm(o.ore)} <small>su ${hm(o.debito)}</small></dd></div>` : ''}<div><dt>Banca ore</dt><dd>${shm(banca(me))}</dd></div><div><dt>Ferie ${yf}</dt><dd>${d.ferie - usati(me, 'F', yf)} <small>di ${d.ferie}</small></dd></div></dl><p><a href="#equita">Ore ed equità del reparto</a></p>`;
  const nov = Object.entries(V.vista(me).avvisi).filter(([, a]) => !a.letto && !/ti propone un cambio|Cambio da approvare| chiede /.test(a.testo)).sort((p, q) => q[1].at - p[1].at);
  const dec = `<section class="${D.length ? 'attesa' : 'quiete'}"><h2>${D.length ? D.length === 1 ? 'Una cosa aspetta te' : `${D.length} cose aspettano te` : 'Niente aspetta una tua risposta'}</h2>${D.length ? `<ul class="lista">${D.map(z => `<li><span class="g">${z.t}</span><span class="az2">${z.b}</span></li>`).join('')}</ul>` : ''}</section>`;
  const novita = nov.length ? `<h2>Novità</h2><ul class="lista">${nov.slice(0, 3).map(vAvviso).join('')}</ul><p><button class="sm" data-a="tutti-letti">${nov.length > 3 ? `Segna come letti tutti e ${nov.length}` : 'Segna come letti'}</button></p>` : '';
  const richieste = `<h2>Le tue richieste</h2>${ic.length ? `<ul class="lista">${ic.join('')}</ul>` : '<p class="mut">Nessuna richiesta in corso.</p>'}<div class="termine"><p><b>Assenze di ${nomeMese(mt)}</b><br>Hai tempo fino a ${dataIt(lt)}. ${mie ? `Ne hai inserite ${mie}.` : 'Non ne hai ancora inserite.'}</p><button data-a="nuova-assenza" data-m="${mt}">Inserisci un'assenza</button></div>`;
  const io1 = `<div class="pros">${testa}</div>`;
  if (!C) return `<div class="due oggi"><div>${io1}${D.length ? dec : ''}${sett}</div><div>${D.length ? '' : dec}${novita}${richieste}${conti}</div></div><p id="agg" class="sm mut">${testoAgg()}</p>`;
  const M = [m0, piu(m0, 1), piu(m0, 2)].filter((m, k) => k === 1 || k === 0 && mese(m).stato !== 'vuoto' || k === 2 && (mese(piu(m0, 1)).stato === 'pubblicato' || mese(m).stato !== 'vuoto'));
  return `<div class="due oggi"><div>${dec}<h2>I mesi</h2>${M.map(vMeseCapo).join('')}</div><div>${io1}${sett}${novita}${richieste}${conti}</div></div><p id="agg" class="sm mut">${testoAgg()}</p>`;
}
const visibile = () => capo() || mese(ym).stato === 'pubblicato';
let vista = memo.get('vista') || (innerWidth < 760 ? 'giorno' : 'mese'), scelto = 0, nuovoG = true;
function vTurno() {
  const x = mese(ym), pieno = Object.keys(x.turni || {}).length, C = capo(), i = input(ym), e = pieno ? err(ym) : [], pub = x.stato === 'pubblicato';
  let h = `<div class="bar"><p>${pieno ? `<span class="pill${pub ? ' ok' : ''}">${pub ? 'Pubblicato' : 'Bozza, la vedi solo tu'}</span>` : C ? 'Turno da generare' : ''}</p>`;
  if (pieno && visibile()) h += `<div class="seg"><button data-a="vista" data-v="giorno" aria-pressed="${vista === 'giorno'}">Giorno</button><button data-a="vista" data-v="mese" aria-pressed="${vista === 'mese'}">Mese</button></div>`;
  if (C && !pieno) h += '<button class="pri" data-a="genera">Genera il turno</button>';
  if (C && pieno) h += (pub ? '' : '<button class="pri" data-a="pubblica">Pubblica</button>') + `<details class="menu"><summary>Altro</summary><div><button data-a="pdf">Scarica il PDF</button><button data-a="pdf" data-motivi="1">PDF con il tipo di assenza</button><button data-a="genera">Rigenera il turno</button>${pub ? '<button data-a="riapri">Riporta in bozza</button>' : ''}</div></details>`;
  if (!C && pieno && visibile()) h += '<button data-a="pdf">Scarica il PDF</button>';
  h += '</div>';
  if (!visibile()) return h + `<p>Il turno di ${nomeMese(ym)} non è ancora stato pubblicato. Puoi già inserire le tue assenze in <a href="#richieste">Richieste</a>.</p>`;
  if (C && !SITO && !pieno && window.GENNAIO && ym === GENNAIO.ym && !Object.keys(dati.assenze).some(k => k.startsWith('foglio-'))) h += '<div class="esito"><div><h3 style="margin-top:0">Prova subito con dati veri</h3><p>Assenze, notti e sedute lette dalla foto del foglio di gennaio.</p><button class="pri" data-a="foglio">Carica il foglio di gennaio e genera</button></div></div>';
  let sint = '';
  if (pieno) {
    const P = T.posti(i).filter(s => s.act !== 'SUP').concat(T.postiRep(i)), b = e.filter(z => z.lvl === 'buco').length, ok = P.length - b, G = {};
    for (const z of e) { const k = z.d + z.testo; (G[k] = G[k] || { ...z, n: 0 }).n++; }
    sint = `<div class="esito">${!e.length ? `<p><b>Tutto coperto.</b> ${P.length} posti assegnati, nessuna regola violata.</p>` : `<p><b>${b ? `${b === 1 ? 'Manca un medico' : `Mancano ${b} medici`} su ${P.length} posti.` : `Tutti i ${P.length} posti sono coperti.`}</b>${ok < P.length || e.length > b ? ' Tocca per aprire il giorno.' : ''}</p><ul>${Object.values(G).map(z => `<li>${!z.d ? `<a href="#equita">${E(z.testo)}</a>` : `<button class="${z.lvl === 'avv' ? 'avv' : ''}" data-a="giorno" data-d="${z.d}"><b>${dataIt(ym + '-' + T.pad(z.d))}</b> ${E(z.testo.replace(' senza medico', '').toLowerCase())}${z.n > 1 ? ', ' + z.n + ' posti' : ''}</button>`}</li>`).join('')}</ul>`}</div>`;
  }
  if (C && !pieno) h += vPrepara(x, true);
  if (vista === 'giorno' && pieno) h += vGiorno(i, x, e) + sint; else {
    h += sint;
    h += griglia(i, x);
    h += `<div class="leg"><span><i class="REP">Rep</i>reparto</span><span><i class="AMB">Amb</i>ambulatorio</span><span><i class="SO">SO</i>sala operatoria</span><span><i class="SO">DS</i>Day Surgery</span><span><i class="SUP">Sup</i>supporto: medico in più la mattina, per completare le ore del mese</span><span><i class="N">N</i>notte</span><span><i class="SN">SN</i>smonto</span><span><i class="R1">1</i><i class="R2">2</i>reperibilità</span>${C ? '<span><i class="F">F</i><i class="CS">CS</i>ferie, congedo</span>' : '<span><i class="AS">A</i>assente</span>'}<span><i>R</i>riposo</span><span><i class="X">×</i>indisponibile</span><span>In ogni riga: mattina, pomeriggio, notte. Tocca un giorno per ${C ? 'modificarlo' : 'i dettagli'}. <a href="#guida">Tutte le sigle</a></span></div>`;
  }
  if (C && pieno) h += vPrepara(x, false);
  if (pieno) h += '<p><a href="#equita">Ore ed equità del mese</a></p>';
  return h;
}
function vGiorno(i, x, e) {
  const G = T.giorni(ym, i.cfg), t = oggi(), me = io(), tu = x.turni, re = x.rep || {};
  if (!scelto || scelto > G.length) scelto = (G.find(g => g.iso >= t) || G[0]).d;
  const g = G[scelto - 1], bk = new Set(e.filter(z => z.lvl !== 'avv').map(z => z.d)), P = T.posti(i).filter(s => s.d === g.d && (s.act !== 'SUP' || tu[s.id])), R = T.postiRep(i).filter(r => r.d === g.d);
  const chi = id => id ? `${viso(id, 'pic')}<span class="${id === me ? 'mio' : ''}">${E(nome(id))}</span>` : '<span class="err">Scoperto</span>';
  const blocco = (h, n, o) => { const q = P.filter(s => s.h === h); return q.length ? `<section><h3>${n}<span>${o}</span></h3>${q.map(s => `<p><span class="tag ${s.act}">${s.tipo ? E(s.tipo) : T.ACT[s.act]}</span>${chi(tu[s.id])}</p>`).join('')}</section>` : ''; };
  const as = i.cfg.dottori.map(m => [m, T.assenza(i, m.id, g.iso)]).filter(z => z[1]);
  return `<div class="striscia">${G.map(z => `<button data-a="scegli" data-d="${z.d}" aria-pressed="${z.d === g.d}" class="${z.fest ? 'fest' : ''}${bk.has(z.d) ? ' buco' : ''}"><small>${GG[z.dow]}</small>${z.d}</button>`).join('')}</div>
  <div class="bar gg"><h3>${dataIt(g.iso)}${g.fest ? ', festivo' : ''}</h3>${capo() ? `<button data-a="giorno" data-d="${g.d}">Modifica il giorno</button>` : ''}</div><div class="fasce">${blocco('M', 'Mattina', '8-14')}${blocco('P', 'Pomeriggio', '14-20')}${blocco('N', 'Notte', '20-8')}<section><h3>Reperibilità</h3>${R.map(r => `<p><span class="tag R${r.r}">${r.r === 1 ? 'Prima' : 'Seconda'}${g.fest ? r.t === 'G' ? ', giorno' : ', notte' : ''}</span>${chi(re[r.id])}</p>`).join('')}</section>${as.length ? `<section><h3>Assenti</h3>${as.map(z => `<p><span class="tag ${z[1]}">${T.KINDS[z[1]].nome}</span>${chi(z[0].id)}</p>`).join('')}</section>` : ''}</div>`;
}
function vPrepara(x, aperto) {
  const G = T.giorni(ym, cfg()), sab = G.filter(g => g.dow === 6 && !g.fest), nt = (x.notti || []).map(n => n.d);
  return `<details id="prep"${aperto || prepAperto ? ' open' : ''}><summary>Dati del mese <span>${nt.length} notti, ${(x.sabatiSO || []).length} sabati operatori, ${(x.sedute || []).length} sedute</span></summary><div class="due"><div>
  <h3>Date delle notti</h3><div class="giorni">${G.map(g => `<button data-a="notte" data-d="${g.d}" aria-pressed="${nt.includes(g.d)}" class="${g.fest ? 'fest' : ''}"><small>${GG[g.dow]}</small>${g.d}</button>`).join('')}</div>
  <p class="sm mut">Il medico di ogni notte lo sceglie l'app. Se è già deciso, impostalo nel dettaglio del giorno.</p></div><div>
  <h3>Sabati con sala operatoria</h3><div class="giorni">${sab.map(g => `<button data-a="sabato" data-d="${g.d}" aria-pressed="${(x.sabatiSO || []).includes(g.d)}"><small>sab</small>${g.d}</button>`).join('')}</div>
  <h3>Sedute particolari</h3><ul class="lista">${(x.sedute || []).map((s, i) => `<li><span class="d">${dataIt(ym + '-' + T.pad(s.d))}</span><span class="g">${E(s.tipo)}, ${T.ACT[s.act].toLowerCase()} ${T.HN[s.h]}</span><button class="sm" data-a="delseduta" data-i="${i}">Togli</button></li>`).join('')}</ul>
  <div class="campi"><label>Giorno<select id="sd">${G.filter(g => !g.fest).map(g => `<option value="${g.d}">${GG[g.dow]} ${g.d}</option>`).join('')}</select></label><label>Tipo<select id="st">${Object.keys(cfg().competenze).map(k => `<option>${E(k)}</option>`).join('')}</select></label><label>Dove<select id="sa"><option value="AMB">Ambulatorio</option><option value="SO">Sala operatoria</option></select></label><label>Quando<select id="sh"><option value="M">Mattina</option><option value="P">Pomeriggio</option></select></label><button data-a="addseduta">Aggiungi</button></div>
  </div></div>${Object.keys(x.turni || {}).length ? '<p class="sm">Dopo aver cambiato questi dati, rigenera il turno.</p>' : ''}</details>`;
}
let prepAperto = false;
function griglia(i, x) {
  const c = i.cfg, G = T.giorni(ym, c), P = {}, R = {}, me = io(), tu = x.turni || {}, st = T.stat(i, tu, x.rep || {}), buchi = {};
  for (const s of T.posti(i)) { if (tu[s.id]) P[tu[s.id] + '|' + s.d + '|' + s.h] = s; else if (s.act !== 'SUP') buchi[s.d] = 1; }
  for (const r of T.postiRep(i)) if ((x.rep || {})[r.id]) R[x.rep[r.id] + '|' + r.d + '|' + r.t] = r.r;
  const pieno = Object.keys(tu).length, t0 = oggi();
  let h = `<div class="scroll cal"><table class="grid"><thead><tr><th class="name">Medico</th>${G.map(g => `<th class="${g.fest ? 'fest' : ''}${g.iso === t0 ? ' oggi' : ''}${pieno && buchi[g.d] ? ' buco' : ''}"><button data-a="giorno" data-d="${g.d}" aria-label="${dataIt(g.iso)}"><small>${GG[g.dow][0].toUpperCase()}</small>${g.d}</button></th>`).join('')}</tr></thead>`;
  for (const d of c.dottori) {
    const R3 = ['', '', ''], o = st[d.id];
    for (const g of G) {
      const cl = g.fest ? 'fest' : '', p = f => P[d.id + '|' + g.d + '|' + f], q = f => R[d.id + '|' + g.d + '|' + (f === 'N' ? 'N' : 'G')], F = ['M', 'P', 'N'];
      const cella = f => { const s = p(f), k = q(f), a = T.assenza(i, d.id, g.iso, f); return s ? [s.act, s.tipo ? cod(s.tipo) : LET[s.act], s.tipo || (s.act === 'SUP' ? 'Supporto: medico in più la mattina' : '')] : k ? ['R' + k, k] : a === 'X' ? ['X', '×'] : null; };
      const td = (n, z, w) => { R3[n] += `<td class="${cl}"${w > 1 ? ` rowspan="${w}"` : ''}${z && z[2] ? ` title="${E(z[2])}"` : ''}>${z ? `<i class="${z[0]}">${z[1]}</i>` : ''}</td>`; };
      const v = F.map(f => p(f) || q(f)), pi = T.assenzaPiena(i, d.id, g.iso), sm = g.d === 1 ? i.ctx.notte === d.id : tu[`${g.d - 1}-N-N-0`] === d.id;
      const tutto = sm ? ['SN', 'SN'] : pi && (!g.fest || pi === 'X') ? [pi, pi === 'X' ? '×' : SIG[pi] || pi, T.KINDS[pi].nome] : null;
      if (tutto && !v.some(Boolean)) td(0, tutto, 3);
      else if (pieno && !g.fest && !pi && !v[0] && !v[1] && !(v[2] && v[2].act) && !cella('M') && !cella('P')) { const z = ['RIP', 'R']; if (cella('N')) { td(0, z, 2); td(2, cella('N'), 1); } else td(0, z, 3); }
      else F.forEach((f, n) => td(n, cella(f), 1));
    }
    h += `<tbody class="${d.id === me ? 'me' : ''}"><tr><th class="name" rowspan="3"><b>${E(d.nome)}</b>${pieno ? `<small>${o.ore} ore, ${shm(o.saldo)}</small>` : ''}</th>${R3.join('</tr><tr>')}</tr></tbody>`;
  }
  return h + '</table></div>';
}
let collega = '';
// segno dell'app: la giornata dalle 8 alle 8, con la fascia di lavoro piena
const barra = s => { const [a, b] = s.k === 'R' ? s.t === 'G' ? [0, 12] : [12, 24] : s.k === 'N' ? [12, 24] : s.h === 'M' ? [0, 6] : [6, 12]; return `<span class="ore24" aria-hidden="true"><i class="${s.k === 'R' ? 'R' + s.r : s.k}" style="left:${a / .24}%;width:${(b - a) / .24}%"></i></span>`; };
function vMiei(altro) {
  const me = altro || io(), x = mese(ym), mio = !altro;
  if (x.stato !== 'pubblicato') return `<p>Il turno di questo mese non è ancora stato pubblicato.</p>`;
  const L = mieiPosti(ym, me), i = input(ym), o = T.stat(i, x.turni, x.rep)[me], D = {}, t = oggi();
  if (!o) return '<p>Non è nel turno di questo mese.</p>';
  L.forEach(s => (D[s.d] = D[s.d] || []).push(s));
  const G = T.giorni(ym, i.cfg), nx = L.find(s => s.k !== 'R' && ym + '-' + T.pad(s.d) >= t), ora = s => s.k === 'N' ? '20-8' : s.h === 'M' ? '8-14' : '14-20', smo = d => d > 1 ? x.turni[`${d - 1}-N-N-0`] === me : i.ctx.notte === me;
  const cella = g => (D[g.d] || []).map(s => `<i class="${s.k === 'R' ? 'R' + s.r : s.k}">${s.k === 'R' ? s.r + (g.fest ? s.t === 'G' ? ' gio' : ' not' : '') : LET[s.act]}</i>`).join('') || (smo(g.d) ? '<i class="SN">SN</i>' : ''), as = g => { const a = T.assenzaPiena(i, me, g.iso); return a && !D[g.d] && !g.fest ? `<i class="${a}">${a === 'X' ? '×' : SIG[a] || a}</i>` : ''; };
  const etic = s => s.k === 'R' ? `${s.r === 1 ? 'Prima' : 'Seconda'} reperibilità, ${s.t === 'G' ? 'giorno' : 'notte'}` : s.k === 'N' ? 'Notte' : `${T.ACT[s.act]}${s.tipo ? ', ' + E(s.tipo) : ''}`, ore = s => s.k === 'R' ? s.t === 'G' ? '8-20' : '20-8' : ora(s), corso = new Set(Object.values(dati.cambi).filter(s => s.ym === ym && ['attesa', 'accettato'].includes(s.stato)).flatMap(s => [s.s1, s.s2]));
  return `<div class="due"><div><div class="pros"><span>${nx ? 'Prossimo turno' : 'Nessun altro turno in questo mese'}</span>${nx ? `<strong>${dataIt(ym + '-' + T.pad(nx.d))}, ${ora(nx)}</strong>${barra(nx)}<b>${T.ACT[nx.act]}${nx.tipo ? ', ' + E(nx.tipo) : ''}</b>` : ''}<span>${hm(o.ore)} ore nel mese su ${hm(o.debito)} dovute</span></div>
  ${mio ? '<button data-a="ics">Aggiungi al calendario del telefono</button>' : ''}</div>
  <div class="mini">${['lun', 'mar', 'mer', 'gio', 'ven', 'sab', 'dom'].map(z => `<b>${z}</b>`).join('')}${'<span></span>'.repeat((G[0].dow + 6) % 7)}${G.map(g => `<div class="${g.fest ? 'fest' : ''}${g.iso === t ? ' oggi' : ''}"><em>${g.d}</em>${cella(g)}${as(g)}</div>`).join('')}</div></div>
  <h2>${mio ? 'Tutti i tuoi turni' : 'Tutti i turni'}</h2><table class="turni"><tbody>${G.filter(g => D[g.d]).map(g => D[g.d].map((s, n) => `<tr class="${n ? '' : 'primo'}${g.iso < t ? ' passato' : ''}"><th>${n ? '' : dataIt(g.iso)}</th><td class="hh">${ore(s)}</td><td>${barra(s)}${etic(s)}</td><td>${mio && g.iso >= t ? corso.has(s.id) ? '<a href="#richieste">Cambio in corso</a>' : `<button class="sm" data-a="cambio" data-id="${s.id}" aria-label="Scambia ${etic(s)} di ${dataIt(g.iso)}">Scambia</button>` : ''}</td></tr>`).join('')).join('')}</tbody></table>`;
}
const ORD = { fatto: 'Approvato: il turno è cambiato', no: 'Chiuso: il turno è rimasto com\'era' };
function vRichieste() {
  const me = io(), C = capo(), c = cfg(), a0 = ym + '-01', a1 = ym + '-31';
  const A = Object.entries(V.vista(me).assenze).filter(([, a]) => a.da <= a1 && a.a >= a0 && (C || a.doc === me || a.stato !== 'attesa')).sort((x, y) => x[1].da < y[1].da ? -1 : 1);
  const S = Object.entries(dati.cambi).filter(([, s]) => s.ym === ym && (C || s.da === me || s.a === me)).sort((x, y) => y[1].at - x[1].at);
  const da = C ? A.filter(z => z[1].stato === 'attesa') : [], dt = a => { const f = s => +s.slice(8), m = s => s.slice(0, 7) === ym; return (m(a.da) ? f(a.da) : dataIt(a.da)) + (a.a !== a.da ? '-' + (m(a.a) ? f(a.a) : dataIt(a.a)) : ''); };
  const perMed = c.dottori.map(d => [d, A.filter(z => z[1].doc === d.id && !da.includes(z))]).filter(z => z[1].length);
  const lib = T.giorni(ym, c).filter(g => !g.fest), occ = Object.values(dati.assenze).filter(a => a.doc === me && a.stato !== 'no' && !a.h), d0 = (lib.find(g => g.iso >= oggi() && !occ.some(a => a.da <= g.iso && g.iso <= a.a)) || lib[0]).iso;
  return `${da.length ? `<div class="attesa"><h3>Da approvare</h3><ul class="lista">${da.map(([id, a]) => `<li><span class="g"><b>${E(nome(a.doc))}</b>, ${T.KINDS[a.tipo].nome.toLowerCase()} ${dataIt(a.da)}${a.a !== a.da ? ' – ' + dataIt(a.a) : ''}<br><span class="sm err">${E(a.perche)}</span></span><button class="sm pri" data-a="assok" data-id="${id}">Approva</button><button class="sm" data-a="assno" data-id="${id}">Rifiuta</button></li>`).join('')}</ul></div>` : ''}<div class="due"><section><h2>Nuova assenza</h2><p class="sm" id="termine"></p>
  <div class="campi">${C ? `<label>Medico<select id="ad">${c.dottori.map(d => `<option value="${E(d.id)}"${d.id === me ? ' selected' : ''}>${E(d.nome)}</option>`).join('')}</select></label>` : ''}
  <label>Tipo<select id="ak">${Object.entries(T.KINDS).filter(z => !z[1].nascosto).map(([k, v]) => `<option value="${k}">${v.nome}</option>`).join('')}</select></label>
  <label>Dal<input type="date" id="af" value="${d0}"></label><label>Al<input type="date" id="at" value="${d0}"></label>
  <label>Fascia<select id="ah"><option value="">Tutto il giorno</option><option value="M">Solo mattina</option><option value="P">Solo pomeriggio</option><option value="N">Solo notte e reperibilità</option></select></label><button class="pri" data-a="addass">Invia</button></div><p class="nota" id="conto" role="status"></p><p class="sm mut">Basta il tipo di assenza: non scrivere mai diagnosi o motivi. I colleghi vedono solo "assente".</p>
  <h2>Cambi turno</h2><details><summary>Come funziona</summary><ol><li>In <a href="#miei">I miei turni</a> premi "Scambia" accanto al turno e scegli un turno di un collega. L'app propone solo scambi che rispettano le regole.</li><li>Il collega risponde da Oggi: accetta o rifiuta.</li><li>Se accetta, un amministratore dà l'ok finale. Solo allora il turno cambia e tutti e due ricevete un avviso.</li><li>Se qualcuno rifiuta, il turno resta com'era: chi ha chiesto riceve un avviso e può proporre un altro scambio.</li></ol></details>${S.length ? `<ul class="lista">${S.map(([id, s]) => `<li><span class="g">${E(nome(s.da))} cede ${E(posto(s.s1, s.ym))} e prende ${E(posto(s.s2, s.ym))} da ${E(nome(s.a))}.${['attesa', 'accettato'].includes(s.stato) ? passiCambio(s) : `<br><b class="sm">${ORD[s.stato]}</b>`}</span>${s.stato === 'attesa' && s.a === me ? btnCambio(id, 'accetta', 'Accetta', 'rifiuta') : ''}${s.stato === 'accettato' && C ? btnCambio(id, 'approva', 'Approva', 'disapprova') : ''}${['attesa', 'accettato'].includes(s.stato) && s.da === me ? `<button class="sm" data-a="ritira" data-id="${id}">Ritira</button>` : ''}</li>`).join('')}</ul>` : '<p class="mut">Nessun cambio richiesto. Si parte da <a href="#miei">I miei turni</a>.</p>'}</section>
  <section><h2>${C ? 'Giorni e ore disponibili' : 'I tuoi giorni e le tue ore'}, ${ym.slice(0, 4)}</h2>${vSaldi(C ? c.dottori : c.dottori.filter(d => d.id === me))}<h2>Assenze di ${nomeMese(ym)}</h2>${perMed.length ? perMed.map(([d, L]) => `<div class="asse"><b>${E(d.nome)}</b><div>${L.map(([id, a]) => `<span class="${a.tipo}">${a.tipo === 'X' ? a.h ? 'No ' + T.HN[a.h] : 'Indisponibile' : T.KINDS[a.tipo].nome} ${dt(a)}${a.stato === 'attesa' ? ' (in attesa)' : a.stato === 'no' ? ' (rifiutata)' : ''}${C || a.doc === me ? `<button data-a="delass" data-id="${id}" aria-label="Elimina ${T.KINDS[a.tipo].nome.toLowerCase()} ${dt(a)} di ${E(d.nome)}">×</button>` : ''}</span>`).join('')}</div></div>`).join('') : '<p class="mut">Nessuna assenza inserita.</p>'}</section></div>`;
}
function vSaldi(L) {
  const y = +ym.slice(0, 4), cel = (d, k) => { const n = d[spettanza[k]]; return `<td>${n ? `<b>${n - usati(d.id, k, y)}</b> <small>di ${n}</small>` : '<small>no</small>'}</td>`; };
  return `<div class="scroll"><table class="t"><thead><tr><th class="name">Medico</th><th>Ferie</th><th>Festività soppresse</th><th>Rischio radiologico</th><th>Banca ore</th></tr></thead><tbody>${L.map(d => `<tr><td class="name">${E(d.nome)}</td>${cel(d, 'F')}${cel(d, 'FS')}${usati(d.id, 'RR', y) || !d.radio ? cel(d, 'RR') : `<td><small>${d.radio}, se spetta</small></td>`}<td><b>${shm(banca(d.id))}</b></td></tr>`).join('')}</tbody></table></div><p class="sm mut">Giorni ancora da usare. Quelli non usati entro il 31 dicembre si perdono. La banca ore conta i mesi pubblicati.</p>`;
}
const modulo = () => ({ doc: $('#ad') ? $('#ad').value : io(), tipo: $('#ak').value, da: $('#af').value, a: $('#at').value, h: $('#ah').value });
function conto() { const p = $('#conto'); if (!p) return; const v = vaglia(modulo()), da = $('#af').value; if (da) { const m = da.slice(0, 7), lim = isoDi(piu(m, -1), cfg().scadenza), tardi = oggi() > lim, q = $('#termine'); q.textContent = `Per ${nomeMese(m)} il termine ${tardi ? 'era' : 'è'} ${dataIt(lim)}.${tardi && !capo() ? " La richiesta passa dall'ok di un amministratore." : ''}`; q.className = 'sm ' + (tardi ? 'err' : 'mut'); } p.textContent = v.no || v.testo + (v.ok.length && !capo() ? ` Serve l'ok di un amministratore: ${v.ok.join(', ')}.` : v.ok.length ? ` Attenzione: ${v.ok.join(', ')}.` : ''); p.classList.toggle('err', !!v.no); }
const btnCambio = (id, a, t, n) => `<button class="sm pri" data-a="${a}" data-id="${id}">${t}</button><button class="sm" data-a="${n}" data-id="${id}">Rifiuta</button>`;
function vEquita() {
  const x = mese(ym); if (!visibile() || !Object.keys(x.turni || {}).length) return `<h2>Ore ed equità</h2><p>Il turno di ${nomeMese(ym)} non è ancora disponibile.</p>`;
  const i = input(ym), c = i.cfg, D = c.dottori, s = T.stat(i, x.turni, x.rep), h = storico(ym), G = T.giorni(ym, c), lav = G.filter(g => !g.fest).length, mx = Math.max(...D.map(d => Math.max(s[d.id].ore, s[d.id].debito))) * 1.02;
  const pieni = D.filter(d => d.ore >= 38), dov = lav * c.minutiGiorno / 60, sb = pieni.map(d => s[d.id].saldo), mn = Math.min(...sb), mxs = Math.max(...sb);
  const M = [['P','Pomeriggi'],['sab','Sabati'],['notti','Notti'],['doppi','Giornate da 12 ore'],['SO','Sala operatoria'],['AMB','Ambulatorio'],['REP','Reparto'],['SUP','Supporto'],['r1','Prima reperibilità'],['r2','Seconda reperibilità'],['rfest','Festivi reperibile']], top = Object.fromEntries(M.map(m => [m[0], Math.max(1, ...D.map(d => s[d.id][m[0]]))]));
  const W = [...new Set(G.map(g => g.w))].map(w => { const q = G.filter(g => g.w === w); return [w, q[0].d, q[q.length - 1].d, q.filter(g => !g.fest).length]; }).filter(z => z[3]);
  return `<h2>${mn === mxs ? `A fine mese hanno tutti la stessa differenza: ${sho(mn)}` : `A fine mese le differenze vanno da ${shm(mn)} a ${sho(mxs)}`}</h2>
  <p>A ${nomeMese(ym)} ci sono ${lav} giorni lavorativi, sabati compresi: ${lav} × ${hm(c.minutiGiorno / 60)} = <b>${ho(dov)}</b> dovute a testa${D.filter(d => d.ore < 38).map(d => ` (${E(d.nome)}: ${hm(s[d.id].debito)})`).join('')}. I turni durano 6 o 12 ore, quindi il totale assegnato va di 6 in 6 e di solito non cade esattamente sulle ore dovute. Per coprire posti altrimenti scoperti si può arrivare a ${hm(c.sforoMax)} ore oltre quelle dovute${c.sforoBase === 'saldo' ? ', dopo aver pareggiato le ore in meno dei mesi precedenti' : ''}.</p>
  <p class="sm mut"><i class="q" style="background:var(--ac)"></i>ore di turno <i class="q" style="background:light-dark(#f2bf57,#b98a2c)"></i>ferie, assenze e recuperi <i class="q" style="background:var(--ink);width:3px"></i>ore dovute</p>
  <div class="ore">${D.map(d => { const o = s[d.id]; return `<b>${E(d.nome)}</b><div class="p"><b style="width:${o.lavorate / mx * 100}%"></b><u style="left:${o.lavorate / mx * 100}%;width:${(o.assenze + o.recupero) / mx * 100}%"></u><s style="left:${o.debito / mx * 100}%"></s></div><span class="v">${hm(o.ore)} su ${hm(o.debito)}</span>`; }).join('')}</div>
  <h2>Conto delle ore</h2><div class="scroll"><table class="t"><thead><tr><th class="name">Medico</th><th>Ore di turno</th><th>Ferie, assenze, recuperi</th><th>Totale</th><th>Ore dovute</th><th>Differenza</th><th>Banca ore prima</th><th>Recuperi usati</th><th>Banca ore a fine mese</th></tr></thead><tbody>${D.map(d => { const o = s[d.id], p = (h[d.id] || { ore: 0 }).ore; return `<tr><td class="name">${E(d.nome)}</td><td>${hm(o.lavorate)}</td><td>${hm(o.assenze + o.recupero)}</td><td><b>${hm(o.ore)}</b></td><td>${hm(o.debito)}</td><td><b>${shm(o.saldo)}</b></td><td>${shm(p)}</td><td>${o.recupero ? '−' + hm(o.recupero) : '0'}</td><td><b>${shm(p + o.banca)}</b></td></tr>`; }).join('')}</tbody></table></div>
  <p class="sm mut">Le ore in più entrano nella banca ore e si possono usare come giorni liberi. Quelle in meno si recuperano nei mesi seguenti.${x.stato === 'pubblicato' ? '' : ' Il turno è in bozza: la banca ore si aggiorna quando viene pubblicato.'}</p>
  <h2>Ore settimana per settimana</h2><p class="sm mut">Conta il totale del mese; le 38 ore settimanali servono da guida, per non concentrare troppo lavoro. Le settimane a cavallo di due mesi o con festivi hanno meno ore dovute.</p><div class="scroll"><table class="t"><thead><tr><th class="name">Medico</th>${W.map(w => `<th>${w[1] === w[2] ? w[1] : w[1] + '-' + w[2]}<br>dovute ${hm(w[3] * c.minutiGiorno / 60)}</th>`).join('')}</tr></thead><tbody>${D.map(d => `<tr><td class="name">${E(d.nome)}</td>${W.map(w => `<td>${hm(s[d.id].settimane[w[0]])}</td>`).join('')}</tr>`).join('')}</tbody></table></div>
  <h2>Chi ha fatto cosa</h2><p>Quanti turni di ogni tipo ha ciascuno. Più lunga è la barra, più turni ha. È normale che chi ha più giorni di assenza ne abbia meno. Se in un mese qualcuno fa di più, il mese dopo l'app gliene assegna meno.</p><div class="scroll"><table class="t car"><thead><tr><th class="name">Medico</th><th>Giorni assente</th>${M.map(m => `<th>${m[1]}</th>`).join('')}</tr></thead><tbody>${D.map(d => `<tr><td class="name">${E(d.nome)}</td><td>${s[d.id].ferie}</td>${M.map(m => { const v = s[d.id][m[0]], no = m[0] === 'notti' && !d.notti || m[0] === 'r1' && (!d.prima || !d.repNotte) || m[0] === 'r2' && !d.repNotte; return `<td>${no && !v ? '<small>non fa</small>' : `<b>${v}</b><i style="width:${v / top[m[0]] * 100}%"></i>`}</td>`; }).join('')}</tr>`).join('')}</tbody></table></div>`;
}
const SIGLE = [['REP','Rep','Reparto'],['AMB','Amb','Ambulatorio'],['SO','SO','Sala operatoria'],['SO','DS','Sala operatoria in Day Surgery, il giovedì mattina'],['SUP','Sup','Supporto: un medico in più la mattina, che affianca i colleghi. Serve a chi non ha ancora raggiunto le ore del mese, e si può spostare senza lasciare scoperto nulla'],['AMB','Fus','Seduta particolare: Fusion. Allo stesso modo ECD per ECDP, Uro urodinamica, Bot botulino, Tra transrettali'],['N','N','Notte, 20-8, vale 12 ore'],['SN','SN','Smonto notte: il giorno dopo la notte non si lavora'],['R1','1','Prima reperibilità'],['R2','2','Seconda reperibilità'],['F','F','Ferie'],['F','FS','Festività soppresse'],['F','RR','Rischio radiologico'],['F','CS','Congedo straordinario'],['F','ML','Altra assenza retribuita'],['F','A','Assente: per i colleghi non si vede il motivo'],['F','RC','Recupero: giorno libero preso dalla banca ore'],['X','×','Indisponibilità'],['RIP','R','Riposo: giorno senza turni']];
function vGuida() {
  return `<h2>Guida rapida</h2><details open><summary>Le sigle del turno</summary><ul class="lista">${SIGLE.map(z => `<li><i class="sg ${z[0]}">${z[1]}</i><span class="g">${z[2]}</span></li>`).join('')}</ul></details>
  <details open><summary>I tipi di assenza</summary><p>I colleghi vedono solo che sei assente, mai il motivo. Il tipo lo vedete tu e un amministratore.</p><ul class="lista">${Object.entries(T.KINDS).filter(z => !z[1].nascosto).map(([, k]) => `<li><span class="g"><b>${k.nome}</b><br>${k.spiega}</span></li>`).join('')}</ul></details>
  <details open><summary>La banca ore</summary><p>Ogni mese l'app confronta le ore fatte con quelle dovute. Le ore in più entrano nella tua banca ore; quelle in meno si recuperano nei mesi seguenti. Quando hai abbastanza ore puoi chiedere un giorno di recupero al posto delle ferie: scala ${ho(cfg().minutiGiorno / 60)}.</p></details>
  <details open><summary>Il cambio turno</summary><p>Tu proponi, il collega accetta, un amministratore dà l'ok. Il turno cambia solo alla fine. Se uno dei due rifiuta, resta tutto com'era e puoi proporre un altro scambio. Gli avvisi si leggono dalla campanella in alto${SITO ? ' e arrivano per email' : ', aprendo l\'app'}.</p></details>`;
}
function vRegole() {
  const c = cfg(), dis = capo() ? '' : ' disabled', gg = [1, 2, 3, 4, 5, 6], F = [['notti','Fa le notti'],['repNotte','Reperibile di notte'],['prima','Prima reperibilità'],['sola','Può stare senza colleghi']], K = [['ferie','Ferie l\'anno'],['soppresse','Festività soppresse'],['radio','Rischio radiologico'],['saldo','Banca ore di partenza']];
  const num = (k, l, st = 1) => `<label>${l}<input type="number" step="${st}" min="0" data-c="${k}" id="c-${k}" value="${c[k]}"${dis}></label>`;
  return `${capo() ? '' : '<p>Solo gli amministratori possono cambiare le regole.</p>'}<h2>Regole del turno</h2><details open><summary>Medici</summary><div class="scroll"><table class="t"><thead><tr><th class="name">Medico</th><th>Ore a settimana</th>${F.map(f => `<th>${f[1]}</th>`).join('')}</tr></thead><tbody>${c.dottori.map((d, i) => `<tr><td class="name">${E(d.nome)}</td><td><input type="number" aria-label="Ore ${E(d.nome)}" data-d="${i}" data-k="ore" value="${d.ore}"${dis}></td>${F.map(f => `<td><input type="checkbox" aria-label="${f[1]} ${E(d.nome)}" data-d="${i}" data-k="${f[0]}"${d[f[0]] ? ' checked' : ''}${dis}></td>`).join('')}</tr>`).join('')}</tbody></table></div></details>
  <details><summary>Ferie e banca ore <span>giorni l'anno e ore di partenza</span></summary><p><b>Banca ore di partenza:</b> le ore che il medico aveva già in più (numero positivo) o in meno (negativo) prima di usare l'app. Si scrive una volta sola; poi l'app la aggiorna da sé. Se si parte da zero, lascia 0.</p><p><b>Rischio radiologico:</b> lo chiede in Richieste chi ne ha diritto. Scrivi 0 per i medici a cui non spetta: così non potranno chiederlo.</p><div class="scroll"><table class="t"><thead><tr><th class="name">Medico</th>${K.map(k => `<th>${k[1]}</th>`).join('')}</tr></thead><tbody>${c.dottori.map((d, i) => `<tr><td class="name">${E(d.nome)}</td>${K.map(k => `<td><input type="number" step="any" aria-label="${k[1]} ${E(d.nome)}" data-d="${i}" data-k="${k[0]}" value="${d[k[0]]}"${dis}></td>`).join('')}</tr>`).join('')}</tbody></table></div></details>
  <details><summary>Medici necessari <span>per attività e giorno</span></summary><div class="scroll"><table class="t"><thead><tr><th class="name">Attività</th>${gg.map(g => `<th>${GG[g]}</th>`).join('')}</tr></thead><tbody>${['M', 'P'].flatMap(h => ['REP', 'AMB', 'SO'].map(a => `<tr><td class="name">${T.ACT[a]} ${T.HN[h]}</td>${gg.map(g => `<td><input type="number" min="0" max="8" aria-label="${T.ACT[a]} ${T.HN[h]} ${GG[g]}" data-h="${h}" data-act="${a}" data-g="${g}" value="${c.copertura[h][a][g]}"${dis}></td>`).join('')}</tr>`)).join('')}</tbody></table></div><div class="campi" style="margin-top:14px"><label>Day Surgery, giovedì mattina<select id="c-daySurgery" data-c="daySurgery"${dis}>${[['dentro','Uno dei posti di sala già previsti'],['extra','Un medico in più'],['no','Non prevista']].map(z => `<option value="${z[0]}"${z[0] === c.daySurgery ? ' selected' : ''}>${z[1]}</option>`).join('')}</select></label></div></details>
  <details><summary>Limiti e scadenze</summary><div class="campi">${num('minutiGiorno', 'Minuti dovuti per giorno (380 = 6h20, 372 = 6,2 ore)')}${num('minutiAssenza', 'Minuti riconosciuti per giorno di ferie o assenza')}${num('doppiMax', 'Giornate doppie a settimana')}${num('doppiMaxSab', 'Giornate doppie se lavora il sabato')}${num('supporto', 'Turni di supporto per mattina')}${num('recuperoMax', 'Ore in meno da recuperare al mese, massimo')}${num('sforoMax', 'Ore in più ammesse nel mese, massimo')}<label>Le ore in più si contano<select id="c-sforoBase" data-c="sforoBase"${dis}><option value="mese"${c.sforoBase === 'mese' ? ' selected' : ''}>mese per mese</option><option value="saldo"${c.sforoBase === 'saldo' ? ' selected' : ''}>dopo aver pareggiato i mesi precedenti</option></select></label>${num('assentiMax', 'Assenti insieme senza ok')}${num('scadenza', 'Termine ferie, giorno del mese')}<label>Patrono (MM-GG)<input id="c-patrono" data-c="patrono" value="${E(c.patrono)}" placeholder="12-06"${dis}></label></div></details>
  <details><summary>Chi può fare cosa</summary><p class="sm mut">Nessun nome selezionato significa tutti.</p>${Object.entries(c.competenze).map(([k, l]) => `<h3>${E(k)}</h3><div class="leg">${c.dottori.map(d => `<label><input type="checkbox" data-s="${E(k)}" value="${E(d.id)}"${l && l.includes(d.id) ? ' checked' : ''}${dis}> ${E(d.nome)}</label>`).join('')}</div>`).join('')}</details>
  <details><summary>Regole fisse</summary><p>Chi fa la notte non lavora lo stesso giorno né il giorno dopo. Domeniche e festivi solo reperibilità. L'app equilibra il totale delle ore del mese e usa le 38 ore settimanali come guida. Nessuno supera il massimo di ore in più del mese. In reparto la mattina c'è lo stesso medico per tutta la settimana; nei giorni in cui ne servono due, il secondo può cambiare. Se manca personale si coprono prima reparto e notti, poi la sala, e resta scoperto l'ambulatorio.</p></details>`;
}

/* ---------- dettaglio del giorno ---------- */
function apri(h) { const d = $('#dlg'); d.innerHTML = h; if (!d.open) d.showModal(); }
const e2 = e => e.filter(z => z.lvl !== 'buco').map(z => z.d + z.testo), tolto = (tu, P, s, id) => { const n = { ...tu }; for (const z of P) if (z.act === 'SUP' && z.h === s.h && n[z.id] === id) delete n[z.id]; return n; }; // chi è di supporto si può spostare
function giorno(d) {
  if (!visibile()) return;
  const x = mese(ym), i = input(ym), c = i.cfg, g = T.giorni(ym, c)[d - 1], C = capo(), tu = x.turni || {}, re = x.rep || {}, bl = x.blocchi || {};
  const riga = (id, lab, sel, ok) => `<div class="riga"><label for="s-${id}">${E(lab)}</label>${C ? `<select id="s-${id}" data-p="${id}"><option value="">${/-SUP-/.test(id) ? 'Nessuno' : 'Scoperto'}</option>${c.dottori.map(m => `<option value="${E(m.id)}"${m.id === sel ? ' selected' : ''}>${E(m.nome)}${ok(m) ? '' : ' (non disponibile)'}</option>`).join('')}</select>${id in bl ? `<button class="sm" data-a="sblocca" data-id="${id}" data-d="${d}" title="Fissato a mano: tocca per liberarlo">Fisso</button>` : '<span></span>'}` : `<b>${sel ? E(nome(sel)) : 'Scoperto'}</b><span></span>`}</div>`;
  const P = T.posti(i).filter(s => s.d === d && (C || s.act !== 'SUP' || tu[s.id])), R = T.postiRep(i).filter(r => r.d === d), e = err(ym).filter(z => z.d === d);
  const as = c.dottori.map(m => [m, T.assenza(i, m.id, g.iso)]).filter(z => z[1]);
  const cnt = {}, bloc = (h, t) => { const q = P.filter(s => s.h === h); return q.length ? `<h3>${t}</h3>` + q.map(s => { const k = s.h + s.act; cnt[k] = (cnt[k] || 0) + 1; return riga(s.id, s.tipo ? `${T.ACT[s.act]}: ${s.tipo}` : `${T.ACT[s.act]}${q.filter(z => z.act === s.act).length > 1 ? ' ' + cnt[k] : ''}`, tu[s.id], m => T.idoneo(c, m, s) && !T.assenza(i, m.id, g.iso, s.h)); }).join('') : ''; };
  const vuoti = C ? P.filter(s => s.act !== 'SUP' && !tu[s.id]) : [], b0 = new Set(e2(T.verifica(i, tu, re))), rim = Object.values(Object.fromEntries(vuoti.map(s => [s.h + s.act + (s.tipo || ''), s]))).map(s => {
    const ok = c.dottori.filter(m => T.idoneo(c, m, s) && !T.assenza(i, m.id, g.iso, s.h) && !P.some(z => z.h === s.h && z.act !== 'SUP' && tu[z.id] === m.id) && e2(T.verifica(i, { ...tolto(tu, P, s, m.id), [s.id]: m.id }, re)).every(z => b0.has(z)));
    return `<div class="rimedio"><b>${T.ACT[s.act]}${s.tipo ? ', ' + E(s.tipo) : ''} ${T.HN[s.h]}: scoperto</b>${ok.length ? `<p class="sm">Può coprirlo senza violare regole:</p><div class="bar">${ok.map(m => `<button class="sm" data-a="copri" data-p="${s.id}" data-m="${E(m.id)}" data-d="${d}">${E(m.nome)}</button>`).join('')}</div>` : `<p class="sm">Nessuno può coprirlo senza violare una regola o le ore del mese.${s.act === 'AMB' ? ' Puoi ridurre l\'ambulatorio di quel giorno, oppure scegliere tu qui sotto.' : ' Puoi scegliere tu qui sotto.'}</p>`}</div>`; }).join('');
  apri(`<h2>${dataIt(g.iso)}${g.fest ? ', festivo' : ''}</h2>${rim}${e.filter(z => !C || z.lvl !== 'buco').map(z => `<p class="sm ${z.lvl === 'err' ? 'err' : ''}">${E(z.testo)}</p>`).join('')}${as.length ? `<p class="sm">Assenti: ${as.map(z => E(z[0].nome) + ' (' + T.KINDS[z[1]].nome.toLowerCase() + ')').join(', ')}</p>` : ''}
  ${bloc('M', 'Mattina, 8-14')}${bloc('P', 'Pomeriggio, 14-20')}${bloc('N', 'Notte, 20-8')}<h3>Reperibilità</h3>${R.map(r => riga(r.id, `${r.r === 1 ? 'Prima' : 'Seconda'}${g.fest ? r.t === 'G' ? ' di giorno' : ' di notte' : ''}`, re[r.id], m => T.idoneoRep(m, r) && !T.repBloccata(i, tu, m.id, r, T.giorni(ym, c)))).join('')}
  ${C ? '<p class="sm mut">Quello che scegli a mano resta fisso quando rigeneri.</p>' : ''}<button data-a="chiudi">Chiudi</button>`);
}
const salvaMese = f => { const x = clone(mese(ym)); for (const k of ['turni', 'rep', 'blocchi']) x[k] = x[k] || {}; f(x); if (x.stato === 'vuoto' && Object.keys(x.turni).length) x.stato = 'bozza'; return fai('mese', { ym, x }, 1); };

/* ---------- cambi ---------- */
async function dlgCambio(id) {
  const me = io(); apri(`<h2>Cedi ${E(posto(id, ym))}</h2><p>Cerco i cambi che rispettano le regole…</p>`); await new Promise(r => setTimeout(r, 30));
  const Z = scambi(ym, me, id), P = {}; for (const z of Z) (P[z.doc] = P[z.doc] || []).push(z.id);
  apri(`<h2>Cedi ${E(posto(id, ym))}</h2>${Z.length ? `<p>In cambio prendi uno di questi turni. Sono tutti scambi che rispettano le regole.</p><label class="campo">Turno che prendi<select id="cs">${Object.entries(P).map(([d, l]) => `<optgroup label="${E(nome(d))}">${l.map(s => `<option value="${s}">${E(nome(d))}: ${E(posto(s, ym))}</option>`).join('')}</optgroup>`).join('')}</select></label><p class="sm mut">Il turno cambia solo dopo il sì del collega e l'ok di un amministratore.</p><div class="bar"><button class="pri" data-a="invia" data-id="${id}">Chiedi il cambio</button><button data-a="chiudi">Annulla</button></div>` : '<p>Nessun collega può scambiare questo turno senza violare una regola.</p><button data-a="chiudi">Chiudi</button>'}`);
}

/* ---------- file ---------- */
async function salvaFile(filename, data) {
  const dl = window.claude && claude.use ? await claude.use('downloads') : null;
  if (dl) { try { await dl.save({ filename, data }); toast('File salvato'); } catch (e) { if (e.code !== 'declined') toast('Il file non si può salvare da qui: apri la pagina da un browser.'); } return; }
  if (window.claude) return toast('Il salvataggio non è disponibile in questa vista.');
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([data])); a.download = filename; a.click();
}
let jsp; const caricaPdf = () => jsp = jsp || new Promise((ok, no) => { const s = document.createElement('script'); s.src = 'jspdf.umd.min.js'; s.onload = ok; s.onerror = () => { jsp = null; no(new Error('jspdf')); }; document.head.append(s); });
async function pdf(motivi) {
  await caricaPdf();
  const D = new jspdf.jsPDF({ orientation: 'landscape', format: 'a4' }), i = { ...input(ym) }, x = mese(ym), c = i.cfg, G = T.giorni(ym, c), tu = x.turni; if (!motivi) i.assenze = i.assenze.map(L.coperta);
  const st = T.stat(i, tu, x.rep);
  const X = 8, NW = 27, CW = (281 - NW - 20) / G.length, Y = 20, H = (178 - 10) / (c.dottori.length * 3), P = {}, R = {};
  T.posti(i).forEach(s => { if (tu[s.id]) P[tu[s.id] + '|' + s.d + '|' + s.h] = s; }); T.postiRep(i).forEach(r => { if (x.rep[r.id]) R[x.rep[r.id] + '|' + r.d + '|' + r.t] = r.r; });
  const COL = { REP: [207, 226, 255], AMB: [205, 238, 214], SO: [230, 218, 252], N: [160, 178, 226], SN: [220, 225, 239], SUP: [230, 235, 235], fest: [255, 236, 196] };
  const cel = (a, b, w, h, t, f, bold, sz = 6.5) => { if (f) { D.setFillColor(...f); D.rect(a, b, w, h, 'FD'); } else D.rect(a, b, w, h); if (t !== '') { D.setFont('helvetica', bold ? 'bold' : 'normal'); D.setFontSize(sz); D.text(String(t), a + w / 2, b + h / 2, { align: 'center', baseline: 'middle' }); } };
  D.setDrawColor(150); D.setLineWidth(.1); D.setFont('helvetica', 'bold'); D.setFontSize(14); D.text(`Turno di servizio medici, ${nomeMese(ym)}`, X, 12);
  D.setFont('helvetica', 'normal'); D.setFontSize(8); D.text(x.stato === 'pubblicato' ? 'Versione pubblicata' : 'Bozza', 289, 12, { align: 'right' });
  G.forEach((g, k) => { cel(X + NW + k * CW, Y, CW, 8, '', g.fest ? COL.fest : null); D.setFont('helvetica', 'bold'); D.setFontSize(7); D.text([String(g.d), GG[g.dow][0].toUpperCase()], X + NW + (k + .5) * CW, Y + 3.2, { align: 'center' }); });
  cel(X, Y, NW, 8, 'Medico', null, 1, 8); cel(X + NW + G.length * CW, Y, 10, 8, 'Ore', null, 1); cel(X + NW + G.length * CW + 10, Y, 10, 8, '+/-', null, 1);
  c.dottori.forEach((d, n) => {
    const y0 = Y + 8 + n * H * 3; cel(X, y0, NW, H * 3, d.nome, null, 1, 9); cel(X + NW + G.length * CW, y0, 10, H * 3, st[d.id].ore, null, 0, 8); cel(X + NW + G.length * CW + 10, y0, 10, H * 3, shm(st[d.id].saldo).replace('−', '-'), null, 0, 8);
    ['M', 'P', 'N'].forEach((f, r) => G.forEach((g, k) => {
      const s = P[d.id + '|' + g.d + '|' + f], q = R[d.id + '|' + g.d + '|' + (f === 'N' ? 'N' : 'G')], pi = T.assenzaPiena(i, d.id, g.iso); let t = '', fl = g.fest ? COL.fest : null, b = 0;
      if (s) { t = s.tipo ? cod(s.tipo) : LET[s.act]; fl = COL[s.act] || null; b = s.act === 'REP'; }
      else if (f === 'M' && (g.d === 1 ? i.ctx.notte === d.id : tu[`${g.d - 1}-N-N-0`] === d.id)) { t = 'SN'; fl = COL.SN; } else if (q) { t = q; b = 1; }
      else { const a = pi ? (f === 'M' ? pi : '') : T.assenza(i, d.id, g.iso, f); if (a && !g.fest) t = a === 'X' ? 'x' : SIG[a] || a; else if (f === 'M' && !pi && !g.fest && !P[d.id + '|' + g.d + '|P'] && !P[d.id + '|' + g.d + '|N']) t = 'R'; }
      cel(X + NW + k * CW, y0 + r * H, CW, H, t, fl, b);
    }));
    D.setDrawColor(20); D.setLineWidth(.4); D.line(X, y0, X + 281, y0); D.setDrawColor(150); D.setLineWidth(.1);
  });
  D.setFont('helvetica', 'normal'); D.setFontSize(7); D.text(`Righe: mattina 8-14, pomeriggio 14-20, notte 20-8. Rep reparto, Amb ambulatorio, SO sala operatoria, DS Day Surgery, Sup supporto (medico in più la mattina), N notte, SN smonto notte, 1 e 2 reperibilità, ${motivi ? 'F ferie, CS congedo, FS festività soppresse, RR rischio radiologico, RC recupero da banca ore' : 'A assente'}, R riposo, x indisponibile.`, X, 203);
  await salvaFile(`turno-${ym}.pdf`, D.output('blob'));
}
function ics() {
  const L = mieiPosti(ym, io()), z = ym.replace('-', ''), n = d => { const [y, m] = ym.split('-').map(Number), t = new Date(Date.UTC(y, m - 1, d + 1)); return t.toISOString().slice(0, 10).replace(/-/g, ''); };
  const ev = L.map(s => { const g = z + T.pad(s.d), [a, b, t] = s.k === 'R' ? s.t === 'G' ? [g + 'T080000', g + 'T200000', `Reperibilità ${s.r}`] : [g + 'T200000', n(s.d) + 'T080000', `Reperibilità ${s.r} notte`] : s.k === 'N' ? [g + 'T200000', n(s.d) + 'T080000', 'Notte'] : [g + (s.h === 'M' ? 'T080000' : 'T140000'), g + (s.h === 'M' ? 'T140000' : 'T200000'), T.ACT[s.act]]; return `BEGIN:VEVENT\r\nUID:${ym}-${s.id}-${io()}@iturni\r\nDTSTAMP:${new Date().toISOString().replace(/[-:]|\.\d+/g, '')}\r\nDTSTART:${a}\r\nDTEND:${b}\r\nSUMMARY:${t}\r\nBEGIN:VALARM\r\nACTION:DISPLAY\r\nDESCRIPTION:${t}\r\nTRIGGER:-PT12H\r\nEND:VALARM\r\nEND:VEVENT`; });
  return salvaFile(`turni-${io()}-${ym}.ics`, `BEGIN:VCALENDAR\r\nVERSION:2.0\r\nPRODID:-//Dotturni//IT\r\n${ev.join('\r\n')}\r\nEND:VCALENDAR\r\n`);
}

/* ---------- medici ---------- */
const tel = t => t.replace(/[^\d+]/g, ''), intero = id => { const p = prof(id); return (p.nomeProprio ? E(p.nomeProprio) + ' ' : '') + E(nome(id)); };
function vMedici() {
  const c = cfg(), C = capo(), me = io(), t = oggi(), m0 = t.slice(0, 7), A = sess.accessi || {};
  if (collega && c.dottori.some(d => d.id === collega)) { const p = prof(collega); return `<div class="capo"><button class="sm" data-a="indietro">‹ Tutti i medici</button>${viso(collega, 'gr')}<div><h2>${intero(collega)}</h2>${p.qualifica ? `<p>${E(p.qualifica)}</p>` : ''}${contatti(p)}</div></div>${vMiei(collega)}`; }
  const nx = id => { for (const m of [m0, piu(m0, 1)]) if (mese(m).stato === 'pubblicato') { const s = mieiPosti(m, id).find(s => s.k !== 'R' && m + '-' + T.pad(s.d) >= t); if (s) return `${dataIt(m + '-' + T.pad(s.d))}, ${T.ACT[s.act].toLowerCase()} ${s.k === 'N' ? '20-8' : s.h === 'M' ? '8-14' : '14-20'}`; } return ''; };
  const acc = d => !SITO || !C ? '' : `<br><span class="sm ${A[d.id] ? 'mut' : 'err'}">${A[d.id] ? A[d.id].email ? 'Accesso attivo' : 'Invitato, non ancora entrato' : 'Senza accesso'}</span>`, att = C && sess.inAttesa || [], liberi = c.dottori.filter(d => !(A[d.id] || {}).email);
  return `<div class="bar"><h2>Medici</h2>${C ? '<button class="pri" data-a="nuovo">Aggiungi medico</button>' : ''}</div>${att.length ? `<div class="attesa"><h3>Chiedono di entrare</h3><p class="sm">Approva solo chi conosci: l'email è confermata, l'identità la verifichi tu.</p><ul class="lista">${att.map((u, n) => `<li><span class="g"><b>${E(u.modulo.nomeProprio)} ${E(u.modulo.cognome)}</b><br><span class="sm">${E(u.email)}${u.modulo.qualifica ? ', ' + E(u.modulo.qualifica) : ''}</span></span><label class="campo">Nel turno è<select id="ap-${n}">${liberi.map(d => `<option value="${E(d.id)}"${d.nome.toLowerCase() === u.modulo.cognome.toLowerCase() ? ' selected' : ''}>${E(d.nome)}</option>`).join('')}</select></label><button class="sm pri" data-a="approva-accesso" data-id="${E(u.id)}" data-n="${n}"${liberi.length ? '' : ' disabled'}>Approva</button><button class="sm" data-a="rifiuta-accesso" data-id="${E(u.id)}">Rifiuta</button></li>`).join('')}</ul></div>` : ''}<ul class="gente">${c.dottori.map(d => { const p = prof(d.id), n = nx(d.id); return `<li>${viso(d.id, 'gr')}<div class="g"><b>${intero(d.id)}</b>${L.capo(d.id) ? ' <span class="mut">amministratore</span>' : ''}<br>${p.qualifica ? `<span>${E(p.qualifica)}</span><br>` : ''}<span class="mut">${n ? 'Prossimo turno: ' + n : 'Nessun turno pubblicato in arrivo'}</span>${contatti(p)}${acc(d)}</div><div class="az"><button class="sm" data-a="collega" data-id="${E(d.id)}">Vedi i turni</button>${d.id === me ? '<a class="bt sm" href="#profilo">Il mio profilo</a>' : ''}${C ? `<button class="sm" data-a="gestisci" data-id="${E(d.id)}" aria-label="Gestisci ${E(d.nome)}">Gestisci</button>` : ''}</div></li>`; }).join('')}</ul>${C && (c.usciti || []).length ? `<h2>Non più in elenco</h2><p class="mut">I turni che hanno fatto restano nello storico.</p><ul class="lista">${c.usciti.map(d => `<li><span class="g"><b>${E(d.nome)}</b> <span class="mut">fino al ${dataIt(d.uscito)} ${d.uscito.slice(0, 4)}</span></span><button class="sm" data-a="riattiva" data-id="${E(d.id)}">Rimetti in elenco</button></li>`).join('')}</ul>` : ''}`;
}
const contatti = p => p.visibile && (p.telefono || p.email) ? `<p class="cont">${p.telefono ? `<a href="tel:${E(tel(p.telefono))}">${E(p.telefono)}</a>` : ''}${p.email ? `<a href="mailto:${E(p.email)}">${E(p.email)}</a>` : ''}</p>` : '';
/* ---------- profilo ---------- */
let fotoNuova; // undefined = non toccata, '' = tolta
function vProfilo() {
  const me = io(), p = dati.profili[me] || {}, f = fotoNuova === undefined ? p.foto : fotoNuova;
  return `<h2>Il mio profilo</h2><form id="fp" class="prof"><div class="foto"><span class="viso mx">${f ? `<img src="${E(f)}" alt="La tua foto">` : E(nome(me).slice(0, 2))}</span><div><label class="bt" for="pf">${f ? 'Cambia foto' : 'Aggiungi una foto'}</label><input type="file" id="pf" accept="image/*">${f ? '<button type="button" class="lk" data-a="via-foto">Togli la foto</button>' : ''}</div></div>
  <div class="campi2"><label class="campo">Nome<input id="p-nomeProprio" maxlength="40" autocomplete="given-name" value="${E(p.nomeProprio)}"></label><label class="campo">Cognome nei turni<input value="${E(nome(me))}" disabled aria-describedby="cg"></label><label class="campo">Qualifica<input id="p-qualifica" maxlength="60" value="${E(p.qualifica)}" placeholder="Per esempio: dirigente medico"></label><label class="campo">Telefono<input id="p-telefono" type="tel" maxlength="25" autocomplete="tel" value="${E(p.telefono)}"></label><label class="campo">Email<input id="p-email" type="email" maxlength="120" autocomplete="email" value="${E(p.email)}"></label></div>
  <p id="cg" class="sm mut">Il cognome nei turni lo cambia un amministratore dalla pagina Medici.</p>
  <label class="si"><input type="checkbox" id="p-visibile"${p.visibile ? ' checked' : ''}><span>Mostra telefono ed email ai colleghi</span></label>
  <label class="si"><input type="checkbox" id="p-mail"${p.mail === false ? '' : ' checked'}><span>Mandami un'email quando esce un turno o c'è un avviso per me</span></label>
  <p class="nota">Foto, telefono e qualifica sono facoltativi e puoi toglierli quando vuoi. Non scrivere qui dati sulla salute. <a href="#privacy">Come trattiamo i dati</a></p>
  <button class="pri" data-a="salva-profilo" type="submit">Salva il profilo</button></form>
  ${SITO ? `<h2>Accesso</h2><p>Entri con <b>${E(sess.email)}</b>. Non c'è una password: a ogni nuovo dispositivo ricevi un codice per email.</p><button data-a="esci">Esci da questo dispositivo</button>` : ''}
  <h2>Altro</h2><ul class="lista"><li><a href="#guida">Guida e sigle</a></li><li><a href="#equita">Ore ed equità</a></li><li><a href="#regole">Regole del turno</a></li><li><a href="#privacy">Informativa privacy</a></li><li><span class="g"><b>I miei dati</b><br><span class="sm mut">Il profilo, le assenze, i cambi e i turni che ti riguardano.</span></span><button class="sm" data-a="mieidati">Scarica i miei dati</button></li>${capo() ? '<li><span class="g"><b>Copia dei dati</b><br><span class="sm mut">Turni, assenze, cambi e profili in un file. Contiene i motivi delle assenze: conservalo con cura.</span></span><button class="sm" data-a="copia">Scarica la copia</button></li>' : ''}</ul>`;
}
async function scegliFoto(t) { // ritaglio quadrato e riduzione: bastano pochi kB
  const f = t.files[0]; if (!f) return; let b; try { b = await createImageBitmap(f); } catch { return toast('Questa immagine non si apre: prova con una JPG o PNG.', 1); }
  const k = document.createElement('canvas'), n = Math.min(b.width, b.height), c = k.getContext('2d'); k.width = k.height = 256; c.fillStyle = '#fff'; c.fillRect(0, 0, 256, 256); c.drawImage(b, (b.width - n) / 2, (b.height - n) / 2.6, n, n, 0, 0, 256, 256);
  let q = .82; do fotoNuova = k.toDataURL('image/jpeg', q); while (fotoNuova.length > 38000 && (q -= .12) > .1); const s = document.querySelector('.foto .viso'); s.innerHTML = `<img src="${fotoNuova}" alt="La tua foto">`; toast('Premi "Salva il profilo" per confermare la foto.');
}
/* ---------- gestione dei medici ---------- */
const spunte = d => [['notti', 'Fa le notti'], ['repNotte', 'Reperibile di notte'], ['prima', 'Può essere prima reperibilità'], ['sola', 'Può stare in servizio senza colleghi']].map(([k, n]) => `<label class="si"><input type="checkbox" id="n-${k}"${d[k] ? ' checked' : ''}><span>${n}</span></label>`).join('');
const LEGGE = () => SITO && !pronto ? legge : { titolare: cfg().titolare, contatto: cfg().contatto };
const AZ_PERSONE = {
  collega(e, b) { collega = b.dataset.id; if (mese(ym).stato !== 'pubblicato' && mese(oggi().slice(0, 7)).stato === 'pubblicato') ym = oggi().slice(0, 7); disegna(); scrollTo(0, 0); }, indietro() { collega = ''; disegna(); },
  nuovo() { apri(`<h2>Aggiungi medico</h2><form><label class="campo">Cognome<input id="n-nome" maxlength="40" autocomplete="off"></label><label class="campo">Ore a settimana<input id="n-ore" type="number" min="1" max="48" value="38"></label>${spunte({ notti: 1, repNotte: 1, prima: 1, sola: 1 })}<p class="sm mut">Ferie e competenze si regolano poi in Regole. Se arriva ad anno iniziato, correggi lì i giorni di ferie.</p><div class="bar"><button class="pri" type="submit" data-a="aggiungi">Aggiungi</button><button type="button" data-a="chiudi">Annulla</button></div></form>`); $('#n-nome').focus(); },
  async aggiungi() { const d = { nome: $('#n-nome').value, ore: $('#n-ore').value }; for (const k of ['notti', 'repNotte', 'prima', 'sola']) d[k] = $('#n-' + k).checked; const r = await fai('medico-aggiungi', { d }); $('#dlg').close(); disegna(); if (SITO && r.id) AZ_PERSONE.gestisci(0, { dataset: { id: r.id } }); },
  gestisci(e, b) {
    const id = b.dataset.id, d = cfg().dottori.find(z => z.id === id), a = (sess.accessi || {})[id], cap = L.capo(id);
    apri(`<h2>${E(d.nome)}</h2><form><label class="campo">Cognome nei turni<input id="n-nome" maxlength="40" value="${E(d.nome)}" autocomplete="off"></label><button class="pri" type="submit" data-a="rinomina" data-id="${E(id)}">Salva il nome</button></form>
    ${SITO ? `<h3>Accesso</h3>${a && a.email ? `<p>Entra con ${E(a.email)}.</p>${id === io() ? '' : `<button data-a="chiudi-accesso" data-id="${E(id)}">Chiudi l'accesso</button>`}` : `<form><p>${a ? `Invitato all'indirizzo ${E(a.invito)}, non è ancora entrato.` : 'Scrivi la sua email: riceve il link per registrarsi ed entra senza altre approvazioni.'}</p><label class="campo">Email<input id="n-mail" type="email" maxlength="120" value="${E(a ? a.invito : '')}"></label><button type="submit" data-a="invita" data-id="${E(id)}">${a ? 'Manda di nuovo l\'invito' : 'Manda l\'invito'}</button></form>`}` : ''}
    <h3>Ruolo</h3><p>${cap ? 'È amministratore: genera e pubblica i turni, approva ferie e cambi, gestisce i medici.' : 'Vede tutti i turni e modifica solo le proprie richieste.'}</p><button data-a="ruolo" data-id="${E(id)}" data-si="${cap ? '' : 1}">${cap ? 'Togli il ruolo di amministratore' : 'Nomina amministratore'}</button>
    <h3>Togli dall'elenco</h3>${cap ? '<p>Prima togligli il ruolo di amministratore.</p>' : `<p>Non entra più nei nuovi turni${SITO ? ' e non può più accedere' : ''}. Le bozze restano con quei posti scoperti, i turni già pubblicati non cambiano.</p><button class="via" data-a="togli" data-id="${E(id)}">Togli ${E(d.nome)}</button>`}<div class="bar"><button data-a="chiudi">Chiudi</button></div>`);
  },
  async rinomina(e, b) { await fai('medico-nome', { id: b.dataset.id, nome: $('#n-nome').value }); $('#dlg').close(); disegna(); },
  togli(e, b) { if (!b.dataset.ok) { b.dataset.ok = 1; b.textContent = 'Conferma: togli dall\'elenco'; return; } return fai('medico-togli', { id: b.dataset.id }).then(() => { $('#dlg').close(); disegna(); }); },
  async riattiva(e, b) { await fai('medico-riattiva', { id: b.dataset.id }); disegna(); },
  async invita(e, b) { const r = await api({ op: 'invita', medico: b.dataset.id, email: $('#n-mail').value }); ricevi(r.stato); $('#dlg').close(); toast(r.m, 1); disegna(); },
  async ruolo(e, b) { await fai('amministratore', { id: b.dataset.id, si: !!b.dataset.si }); $('#dlg').close(); disegna(); },
  async 'approva-accesso'(e, b) { const r = await api({ op: 'approva', utente: b.dataset.id, medico: $('#ap-' + b.dataset.n).value }); ricevi(r.stato); toast(r.m); disegna(); },
  async 'rifiuta-accesso'(e, b) { const r = await api({ op: 'rifiuta', utente: b.dataset.id }); ricevi(r.stato); toast(r.m); disegna(); },
  async 'chiudi-accesso'(e, b) { const r = await api({ op: 'chiudi', medico: b.dataset.id }); ricevi(r.stato); $('#dlg').close(); toast(r.m); disegna(); },
  'via-foto'() { fotoNuova = ''; const s = document.querySelector('.foto .viso'); s.textContent = nome(io()).slice(0, 2); toast('Premi "Salva il profilo" per confermare.'); },
  async 'salva-profilo'() { const p = { foto: fotoNuova, visibile: $('#p-visibile').checked, mail: $('#p-mail').checked }; for (const k of ['nomeProprio', 'qualifica', 'telefono', 'email']) p[k] = $('#p-' + k).value; await fai('profilo', { p }); fotoNuova = undefined; disegna(); },
  async copia() { const o = SITO ? await api({ op: 'esporta' }) : { formato: 'turni-medici', creato: new Date().toISOString(), dati: { ...dati, avvisi: {} } }; await salvaFile(`turni-dati-${oggi()}.json`, JSON.stringify(o)); },
  async mieidati() { const me = io(), o = { profilo: dati.profili[me] || {}, assenze: Object.values(dati.assenze).filter(a => a.doc === me), cambi: Object.values(dati.cambi).filter(s => s.da === me || s.a === me), avvisi: Object.values(dati.avvisi).filter(a => a.a === me), turni: Object.fromEntries(Object.keys(dati.mesi).filter(m => mese(m).stato === 'pubblicato').map(m => [m, mieiPosti(m, me).map(s => posto(s.id, m))])) }; await salvaFile('i-miei-dati.json', JSON.stringify(o, null, 2)); },
  async esci() { await api({ op: 'esci' }).catch(() => {}); memo.set('tok', ''); memo.set('foto', '{}'); location.href = location.pathname; },
  async 'fai-entra'() { const e = $('#e-email').value, r = await api({ op: 'entra', email: e }); passo(r, e); },
  async 'fai-registra'() { const e = $('#e-email').value, m = {}; for (const k of ['nomeProprio', 'cognome', 'telefono', 'qualifica']) m[k] = $('#e-' + k).value; const r = await api({ op: 'registra', email: e, modulo: m, letto: $('#e-letto').checked }); passo(r, e); },
  async 'fai-codice'() { const r = await api({ op: 'codice', id: sess.id, codice: $('#e-cod') ? $('#e-cod').value : sess.cod }); if (r.passo === 'attesa') { porta = 'attesa'; history.replaceState(0, '', location.pathname); return accesso(); } memo.set('tok', r.token); ricevi(r.stato); history.replaceState(0, '', location.pathname + (dati.profili[io()] && dati.profili[io()].foto ? '' : '#profilo')); stato(''); rotta(); },
  porta(e, b) { porta = b.dataset.v; accesso(); }
};
/* ---------- ingresso (solo sito) ---------- */
function passo(r, e) { porta = 'codice'; sess.id = r.id; sess.mail = e; accesso(); }
function accesso(msg) {
  stato(''); document.body.classList.add('fuori'); if ($('#dlg').open) $('#dlg').close();
  const c = (id, t, a = '', v = '') => `<label class="campo">${t}<input id="e-${id}" ${a} value="${E(v)}"></label>`, em = c('email', 'Email', 'type="email" autocomplete="email" maxlength="120"', sess.mail), altro = (v, t) => `<button type="button" class="lk" data-a="porta" data-v="${v}">${t}</button>`;
  const P = {
    spento: '<h2>Sito non ancora collegato</h2><p>Manca l\'indirizzo del servizio Google nel file config.js.</p>',
    entra: `<h2>Entra</h2><p>Scrivi la tua email: ti mandiamo un codice. Non serve una password.</p>${em}<button class="pri" type="submit" data-a="fai-entra">Mandami il codice</button><p>Prima volta? ${altro('registra', 'Registrati')}</p>`,
    registra: `<h2>Registrati</h2><p>Usa l'indirizzo su cui hai ricevuto l'invito. Se non ne hai uno, un amministratore dovrà approvarti.</p>${em}<div class="campi2">${c('nomeProprio', 'Nome', 'autocomplete="given-name" maxlength="40"')}${c('cognome', 'Cognome', 'autocomplete="family-name" maxlength="40"')}${c('telefono', 'Telefono, facoltativo', 'type="tel" autocomplete="tel" maxlength="25"')}${c('qualifica', 'Qualifica, facoltativa', 'maxlength="60"')}</div><p class="sm mut">Non scrivere dati sulla salute. Telefono ed email restano nascosti ai colleghi finché non scegli di mostrarli.</p><label class="si"><input type="checkbox" id="e-letto"><span>Ho letto l'<a href="#privacy">informativa privacy</a></span></label><button class="pri" type="submit" data-a="fai-registra">Registrati</button><p>Hai già un accesso? ${altro('entra', 'Entra')}</p>`,
    codice: `<h2>Controlla la posta</h2><p>Se ${E(sess.mail)} è un indirizzo valido per Dotturni, trovi un'email con un codice di 6 cifre. Guarda anche nello spam.</p>${c('cod', 'Codice', 'inputmode="numeric" autocomplete="one-time-code" maxlength="7"')}<button class="pri" type="submit" data-a="fai-codice">Conferma</button><p>${altro('entra', 'Usa un altro indirizzo o chiedi un nuovo codice')}</p>`,
    link: '<h2>Conferma il tuo indirizzo</h2><p>Sei arrivato qui dal link ricevuto per email.</p><button class="pri" type="submit" data-a="fai-codice">Conferma ed entra</button>',
    attesa: '<h2>Email confermata</h2><p>Manca l\'approvazione di un amministratore. Ti arriva un\'email appena puoi entrare.</p>'
  };
  $('#main').innerHTML = `<form class="porta"><p class="logo">Dotturni</p>${msg ? `<p class="err" role="alert">${E(msg)}</p>` : ''}${P[porta]}<p class="sm mut piede">Turni di reparto, solo per il personale autorizzato. <a href="#privacy">Informativa privacy</a></p></form>`;
  const f = document.querySelector('.porta input'); if (f && !msg) f.focus();
}
/* ---------- informativa: bozza, la completa chi è titolare dei dati ---------- */
function vPrivacy() {
  const l = LEGGE(), manca = !l.titolare || !l.contatto, C = pronto && capo(), t = l.titolare ? E(l.titolare) : '<b class="err">da completare</b>', k = l.contatto ? E(l.contatto) : '<b class="err">da completare</b>';
  return `<div class="testo"><h2>Informativa privacy</h2>${manca ? '<p class="attesa">Bozza. Mancano il titolare del trattamento e il contatto: vanno decisi con il responsabile della protezione dei dati dell\'ospedale prima di usare l\'app con dati veri.</p>' : '<p class="mut">Testo predisposto da chi gestisce l\'app. Non sostituisce le informative dell\'ospedale.</p>'}
  ${C ? `<div class="campi"><label>Titolare del trattamento<input id="c-titolare" data-c="titolare" maxlength="160" value="${E(l.titolare)}"></label><label>Contatto per la privacy<input id="c-contatto" data-c="contatto" maxlength="160" value="${E(l.contatto)}"></label></div>` : ''}
  <h3>Chi decide sui dati</h3><p>Titolare del trattamento: ${t}. Per domande o richieste: ${k}.</p>
  <h3>A cosa servono</h3><p>A organizzare i turni del reparto: preparare il calendario, gestire assenze e cambi, contare le ore, avvisare chi è coinvolto. Non servono a valutare le persone, a controllarne la presenza o a prendere provvedimenti. Il turno proposto dall'app lo controlla e lo approva sempre un amministratore.</p>
  <h3>Quali dati</h3><ul><li>Cognome, regole di turno, turni e reperibilità, ore del mese e banca ore.</li><li>Date e tipo di assenza, per esempio ferie o recupero. Mai diagnosi, certificati o motivi: l'app non li chiede e non vanno scritti.</li><li>Email per entrare. Nome, telefono, qualifica e foto solo se li inserisci tu.</li><li>Data in cui hai letto questa informativa.</li></ul><p>L'app non contiene dati di pazienti e non deve contenerne.</p>
  <h3>Chi li vede</h3><ul><li>Tutti i medici in elenco vedono i turni e sanno se un collega è assente, senza il tipo di assenza.</li><li>Tu e gli amministratori vedete il tipo delle tue assenze.</li><li>Telefono ed email li vedono i colleghi solo se lo scegli nel profilo.</li><li>Chi cura la parte tecnica, esterno al reparto, può modificare il programma e, avendo accesso all'account Google che lo ospita, può tecnicamente vedere tutti i dati. Deve essere autorizzato dal titolare e tenuto alla riservatezza.</li></ul>
  <h3>Dove stanno</h3><p>In un foglio Google di un account dedicato, che spedisce anche le email. Le pagine sono ospitate da GitHub, che non riceve turni né assenze ma, come ogni sito, registra gli indirizzi di connessione. Google e GitHub possono trattare dati anche fuori dall'Unione europea.</p>
  <h3>Per quanto tempo</h3><p>Turni e assenze restano finché servono a calcolare ore ed equità; il termine lo fissa il titolare. Quando un medico esce dall'elenco, accesso, foto e contatti si cancellano subito. Per lo storico restano cognome, turni e assenze già registrati. Le registrazioni rifiutate si cancellano subito.</p>
  <h3>Base giuridica e diritti</h3><p>La base giuridica la indica il titolare: tra datore e dipendente il consenso di solito non è valido, quindi l'app non lo chiede. Puoi vedere e scaricare i tuoi dati dal profilo, correggerli, e chiedere al contatto qui sopra cancellazione, limitazione o opposizione. Puoi rivolgerti al <a href="https://www.garanteprivacy.it" target="_blank" rel="noopener">Garante per la protezione dei dati personali</a>.</p>
  <h3>Sul tuo dispositivo</h3><p>L'app salva solo quello che serve a tenerti collegato e a mostrare le foto. Nessun cookie pubblicitario, nessuna statistica.</p></div>`;
}
let bozza = null; // quello che si stava scrivendo quando si apre l'informativa
const disegnaPrivacy = () => { $('#main').innerHTML = `<p class="indietro"><button data-a="dalla-privacy">Indietro</button></p>${vPrivacy()}`; };
AZ_PERSONE['dalla-privacy'] = () => { if (SITO && !pronto) { history.replaceState(0, '', location.pathname); tab = 'oggi'; accesso(); for (const k in bozza || {}) { const i = document.getElementById(k); if (i && i.type !== 'checkbox') i.value = bozza[k]; } } else history.back(); };
document.addEventListener('submit', e => e.preventDefault());

/* ---------- azioni ---------- */
const AZ = {
  vista(e, b) { vista = b.dataset.v; memo.set('vista', vista); nuovoG = true; disegna(); },
  scegli(e, b) { scelto = +b.dataset.d; disegna(); },
  async foglio(e, b) {
    if (generando) return; generando = 1; b.disabled = true;
    try {
      const A = GENNAIO.assenze.map((a, i) => ['foglio-' + T.pad(i + 1), { ...a, stato: 'ok', at: Date.now() }]);
      for (let i = 0; i < A.length; i += 4) { b.textContent = `Carico le assenze, ${Math.min(i + 4, A.length)} di ${A.length}`; await Promise.all(A.slice(i, i + 4).map(z => scrivi('assenze', ...z))); }
      await salvaMese(x => { x.notti = GENNAIO.notti; x.sedute = GENNAIO.sedute; x.sabatiSO = []; });
    } finally { generando = 0; }
    await AZ.genera(e, b);
  },
  async genera(e, b) {
    if (generando) return; if (mese(ym).stato === 'pubblicato' && !b.dataset.si) return apri(`<h2>Rigenerare ${nomeMese(ym)}?</h2><p>Questo turno è già pubblicato. Se lo rigeneri torna in bozza: i colleghi non lo vedono più finché non lo pubblichi di nuovo, e molti turni possono cambiare.</p><p>Restano ferme le scelte fatte a mano e i cambi approvati.</p><div class="bar"><button class="via" data-a="genera" data-si="1">Rigenera</button><button class="pri" data-a="chiudi">Lascia com'è</button></div>`); generando = 1; b.disabled = true; b.innerHTML = 'Genero… <progress max="1" value="0"></progress>';
    try {
      const m = ym, i = { ...input(m), cfg: { ...cfg(), usciti: undefined } }, x = clone(mese(m)), r = await T.genera(i, { storico: storico(m), blocchi: x.blocchi || {}, avanza: v => { const p = b.querySelector('progress'); if (p) p.value = v; } });
      Object.assign(x, { turni: r.turni, rep: r.rep, stato: 'bozza', cfg: i.cfg, generato: Date.now() });
      await fai('mese', { ym: m, x }); prepAperto = false;
      if (r.scartati.length) toast(`${r.scartati.length} scelte manuali non rispettavano le regole e sono state rifatte`);
    } finally { generando = 0; if (b.dataset.si) $('#dlg').close(); disegna(); }
  },
  async pubblica(e, b) {
    const m = b.dataset.m || ym; if (b.dataset.si) { b.disabled = true; try { await fai('pubblica', { ym: m }); } finally { $('#dlg').close(); } return disegna(); }
    const G = {}, E1 = err(m), r = E1.filter(z => z.lvl === 'err').length, att = Object.values(dati.assenze).filter(a => a.stato === 'attesa' && a.da.slice(0, 7) <= m && a.a.slice(0, 7) >= m).length; for (const z of E1) if (z.lvl === 'buco') (G[z.d + z.testo] = G[z.d + z.testo] || { ...z, n: 0 }).n++;
    const B = Object.values(G), nb = B.reduce((p, z) => p + z.n, 0);
    apri(`<h2>Pubblicare ${nomeMese(m)}?</h2>${nb || r || att ? `<p>Prima di pubblicare, sappi che:</p><ul>${nb ? `<li><b class="err">${nb === 1 ? 'Resta un posto scoperto' : `Restano ${nb} posti scoperti`}</b>: ${B.map(z => `${E(z.testo.replace(' senza medico', '').toLowerCase())} di ${dataIt(isoDi(m, z.d))}${z.n > 1 ? ` (${z.n})` : ''}`).join(', ')}.</li>` : ''}${r ? `<li><b class="err">${quanti(r, 'Una regola non è rispettata', 'regole non sono rispettate')}</b>.</li>` : ''}${att ? `<li><b class="err">${quanti(att, 'Una richiesta di assenza è', 'richieste di assenza sono')} ancora senza risposta</b>.</li>` : ''}</ul>` : '<p>Tutti i posti sono coperti e le regole sono rispettate.</p>'}<p>Ogni medico vede subito il turno e riceve un avviso. Puoi ancora correggerlo dopo.</p><div class="bar"><button class="pri" data-a="pubblica" data-si="1" data-m="${m}">Pubblica e avvisa tutti</button><button data-a="chiudi">Non ancora</button></div>`);
  },
  'vai-mese'(e, b) { ym = b.dataset.m; scelto = 0; nuovoG = true; prepAperto = !Object.keys(mese(ym).turni || {}).length; location.hash = 'turno'; },
  'mese-mio'() { const m = oggi().slice(0, 7); ym = mese(m).stato === 'pubblicato' && +oggi().slice(8) < 25 ? m : mese(piu(m, 1)).stato === 'pubblicato' ? piu(m, 1) : m; },
  'nuova-assenza'(e, b) { ym = b.dataset.m; location.hash = 'richieste'; },
  async 'apri-avviso'(e, b) { const { id, h, m } = b.dataset; if (m) ym = m; if ($('#dlg').open) $('#dlg').close(); if (location.hash.slice(1) !== h) location.hash = h; await fai('letti', { ids: [id] }, 1); disegna(); },
  async 'tutti-letti'() { await fai('letti', { ids: Object.entries(V.vista(io()).avvisi).filter(([, a]) => !a.letto).map(z => z[0]) }, 1); disegna(); },
  async copri(e, b) { const { p, m, d } = b.dataset; await salvaMese(x => { for (const k in x.turni) if (x.turni[k] === m && k.startsWith(`${d}-${p.split('-')[1]}-SUP-`)) delete x.turni[k]; x.turni[p] = m; x.blocchi[p] = m; }); toast(`${nome(m)} copre il posto`); giorno(+d); },
  async riapri() { await fai('riapri', { ym }); disegna(); },
  pdf: (e, b) => pdf(b.dataset.motivi), ics, giorno: (e, b) => giorno(+b.dataset.d), chiudi: () => { $('#dlg').close(); disegna(); },
  async notte(e, b) { const d = +b.dataset.d; prepAperto = true; await salvaMese(x => { const k = (x.notti || []).findIndex(n => n.d === d); x.notti = x.notti || []; if (k < 0) x.notti.push({ d, doc: null }); else { x.notti.splice(k, 1); delete x.turni[d + '-N-N-0']; delete x.blocchi[d + '-N-N-0']; } x.notti.sort((a, b) => a.d - b.d); }); disegna(); },
  async sabato(e, b) { const d = +b.dataset.d; prepAperto = true; await salvaMese(x => { const s = new Set(x.sabatiSO); if (s.has(d)) { s.delete(d); delete x.turni[d + '-M-SO-0']; } else s.add(d); x.sabatiSO = [...s]; }); disegna(); },
  async addseduta() { const v = { d: +$('#sd').value, tipo: $('#st').value, act: $('#sa').value, h: $('#sh').value }; prepAperto = true; await salvaMese(x => { x.sedute = [...(x.sedute || []), v].sort((a, b) => a.d - b.d); }); disegna(); },
  async delseduta(e, b) { prepAperto = true; await salvaMese(x => x.sedute.splice(+b.dataset.i, 1)); disegna(); },
  async sblocca(e, b) { await salvaMese(x => { delete x.blocchi[b.dataset.id]; }); giorno(+b.dataset.d); },
  async addass() { await fai('assenza', { a: modulo() }); disegna(); },
  async delass(e, b) { const a = dati.assenze[b.dataset.id]; if (a && !b.dataset.si) return apri(`<h2>Togliere questa assenza?</h2><p>${E(nome(a.doc))}, ${T.KINDS[a.tipo].nome.toLowerCase()}, ${periodo(a)}.</p><div class="bar"><button class="via" data-a="delass" data-si="1" data-id="${E(b.dataset.id)}">Togli</button><button data-a="chiudi">Lascia</button></div>`); if (b.dataset.si) $('#dlg').close(); await fai('assenza-togli', { id: b.dataset.id }); disegna(); },
  async assok(e, b) { await fai('assenza-esito', { id: b.dataset.id, si: true }); disegna(); }, async assno(e, b) { await fai('assenza-esito', { id: b.dataset.id, si: false }); disegna(); },
  cambio: (e, b) => dlgCambio(b.dataset.id),
  async invia(e, b) { await fai('cambio-chiedi', { ym, s1: b.dataset.id, s2: $('#cs').value }); $('#dlg').close(); disegna(); },
  async accetta(e, b) { await fai('cambio-risposta', { id: b.dataset.id, si: true }); disegna(); }, async rifiuta(e, b) { await fai('cambio-risposta', { id: b.dataset.id, si: false }); disegna(); },
  async approva(e, b) { await fai('cambio-esito', { id: b.dataset.id, si: true }); disegna(); }, async disapprova(e, b) { await fai('cambio-esito', { id: b.dataset.id, si: false }); disegna(); },
  async ritira(e, b) { await fai('cambio-ritira', { id: b.dataset.id }); disegna(); },
  ...AZ_PERSONE
};

document.addEventListener('click', e => { const b = e.target.closest('[data-a]'); if (b && AZ[b.dataset.a]) prova(AZ[b.dataset.a])(e, b); });
document.addEventListener('change', prova(async e => {
  const t = e.target, q = t.dataset;
  if (/^a[dktfh]$/.test(t.id)) { const f = $('#af'), l = $('#at'), n = (cfg().dottori.find(d => d.id === modulo().doc) || {}).radio; if ($('#ak').value === 'RR' && n && f.value) l.value = new Date(Date.parse(f.value) + (n - 1) * 864e5).toISOString().slice(0, 10); else if (t.id === 'af' && l.value < f.value) l.value = f.value; return conto(); }
  if (t.id === 'io') { memo.set('io', t.value); collega = ''; return disegna(); }
  if (t.id === 'pf') return scegliFoto(t);
  if (q.p) { const id = q.p, d = +id.match(/\d+/)[0]; await salvaMese(x => { const o = id[0] === 'R' ? x.rep : x.turni; if (t.value) o[id] = t.value; else delete o[id]; x.blocchi[id] = t.value || null; }); return giorno(d); }
  if (!t.closest('#main') || !(q.c || q.d || q.act || q.s)) return;
  const c = cfg(), n = t.type === 'number', v = t.type === 'checkbox' ? t.checked : n ? +t.value : t.value;
  if (n && (t.value === '' || !isFinite(v))) return toast('Inserisci un numero');
  if (q.c) { if (q.c === 'patrono' && v && !/^\d\d-\d\d$/.test(v)) return toast('Scrivi il patrono come mese-giorno, per esempio 12-06'); c[q.c] = v; }
  else if (q.s) c.competenze[q.s] = [...document.querySelectorAll('#main [data-s]')].filter(z => z.dataset.s === q.s && z.checked).map(z => z.value);
  else if (q.act) c.copertura[q.h][q.act][+q.g] = v; else c.dottori[+q.d][q.k] = v;
  await fai('config', { c }, 1); toast(['titolare', 'contatto'].includes(q.c) ? 'Salvato' : 'Salvato. Vale dalla prossima generazione.'); if (['titolare', 'contatto'].includes(q.c)) disegna();
}));
$('#main').addEventListener('toggle', e => { if (e.target.id === 'prep') prepAperto = e.target.open; }, true);
$('#dlg').addEventListener('close', () => disegna());
const vai = n => { ym = piu(ym, n); prepAperto = false; scelto = 0; nuovoG = true; disegna(); };
$('#prec').onclick = () => vai(-1); $('#succ').onclick = () => vai(1);
$('#campana').onclick = prova(async () => {
  const me = io(), L = Object.entries(V.vista(me).avvisi).sort((x, y) => y[1].at - x[1].at);
  apri(`<h2>Avvisi per ${E(nome(me))}</h2>${L.length ? `<ul class="lista">${L.slice(0, 40).map(vAvviso).join('')}</ul>` : '<p>Nessun avviso.</p>'}<button data-a="chiudi">Chiudi</button>`);
  const ids = L.filter(z => !z[1].letto).map(z => z[0]); if (ids.length) await fai('letti', { ids }, 1);
});
const rotta = () => { const h = location.hash.slice(1); tab = ['oggi', 'turno', 'miei', 'richieste', 'equita', 'regole', 'guida', 'medici', 'profilo', 'privacy'].includes(h) ? h : 'oggi'; collega = ''; if (SITO && !pronto) { if (tab === 'privacy') { const m = {}; document.querySelectorAll('.porta input').forEach(i => m[i.id] = i.value); bozza = m; disegnaPrivacy(); } return; } disegna(); };
addEventListener('hashchange', () => { rotta(); scrollTo(0, 0); });
const hot = window.claude && claude.hot, riparti = d => { if (d && d.ym) { ym = d.ym; ymScelto = true; } if (!SITO) rotta(); else if (location.hash.length > 1 && !/^#(codice|registrati)/.test(location.hash)) tab = location.hash.slice(1);  avvia(); };
if (hot) hot.snapshot(() => ({ ym }));
hot && hot.ready ? hot.ready(riparti) : riparti(hot && hot.data);
}
