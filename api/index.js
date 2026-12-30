/**
 * API — ICC 2027 (ASCo) : programme, inscriptions, attestations. La soumission des résumés est dans api/resumes.js (même projet).
 * Fonction serverless Vercel. Toutes les règles métier viennent de lib/programme.js.
 *
 * POST /api  { fn, args, token }
 * GET  /api  → état de la configuration (base, mot de passe)
 *
 * Variables d'environnement :
 *   ADMIN_PASSWORD   mot de passe de l'administration (obligatoire)
 *   SESSION_SECRET   clé de signature des sessions (recommandé)
 *   KV_REST_API_URL / KV_REST_API_TOKEN  (ou UPSTASH_REDIS_REST_URL / _TOKEN) — ajoutées par Vercel › Storage
 *   PROPOSAL_CODE    code d'accès facultatif pour le formulaire des présidents de section
 *   DB_PREFIX        préfixe des clés (défaut : prog10). Permet de partager la base Upstash avec la plateforme des résumés.
 *   SMTP_USER / SMTP_PASS / MAIL_FROM  e-mails (Gmail + mot de passe d'application) — lus par api/resumes.js
 */
const crypto = require('crypto');
const { Redis } = require('@upstash/redis');
const PROG = require('../lib/programme.js');

const NS = (process.env.DB_PREFIX || 'icc27') + ':prog';
const K = { prospects: `${NS}:prospects`, prosseq: `${NS}:prosseq`, logi: `${NS}:logi`, spons: `${NS}:sponsoring`, sponreq: `${NS}:sponsors`, sponseq: `${NS}:sponseq`, pdfMeta: `${NS}:pdf:meta`, pdfData: `${NS}:pdf:data`, congress: `${NS}:congress`, sessions: `${NS}:sessions`, persons: `${NS}:persons`, proposals: `${NS}:proposals`, regs: `${NS}:registrations`, mails: `${NS}:mails`, attnote: `${NS}:attnote`, comite: `${NS}:comite`, comimg: `${NS}:comimg`, attsent: `${NS}:attsent`, attpart: `${NS}:attpart`, coauth: `${NS}:coauth`, peval: `${NS}:peval`, imgs: `${NS}:imgs`, audit: `${NS}:audit`, seq: `${NS}:seq:` };
class UserError extends Error {}
const fail = m => { throw new UserError(m); };

let _r;
function db() {
  if (_r) return _r;
  const url = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;
  if (!url || !token) fail('Base de données non configurée : connectez Upstash Redis au projet (Vercel › Storage), puis redéployez.');
  _r = new Redis({ url, token, automaticDeserialization: false });
  return _r;
}
const parse = v => { if (v == null) return null; if (typeof v === 'object') return v; try { return JSON.parse(v); } catch (e) { return null; } };
const hAll = async k => { const h = await db().hgetall(k); return h ? Object.values(h).map(parse).filter(Boolean) : []; };

/* Adaptateur de stockage Redis pour le service partagé */
const store = {
  getCongress: async () => parse(await db().get(K.congress)),
  setCongress: async c => { await db().set(K.congress, JSON.stringify(c)); },
  sessions: () => hAll(K.sessions),
  getSession: async id => parse(await db().hget(K.sessions, id)),
  putSession: async s => { await db().hset(K.sessions, { [s.id]: JSON.stringify(s) }); },
  delSession: async id => { await db().hdel(K.sessions, id); },
  persons: () => hAll(K.persons),
  getPerson: async id => parse(await db().hget(K.persons, id)),
  putPerson: async p => { await db().hset(K.persons, { [p.id]: JSON.stringify(p) }); },
  delPerson: async id => { await db().hdel(K.persons, id); },
  proposals: () => hAll(K.proposals),
  getProposal: async id => parse(await db().hget(K.proposals, id)),
  putProposal: async p => { await db().hset(K.proposals, { [p.id]: JSON.stringify(p) }); },
  delProposal: async id => { await db().hdel(K.proposals, id); },
  registrations: () => hAll(K.regs),
  getReg: async id => parse(await db().hget(K.regs, id)),
  putReg: async r => { await db().hset(K.regs, { [r.id]: JSON.stringify(r) }); },
  delReg: async id => { await db().hdel(K.regs, id); },
  audit: async n => ((await db().lrange(K.audit, 0, (n || 300) - 1)) || []).map(parse).filter(Boolean),
  addAudit: async e => { await db().lpush(K.audit, JSON.stringify(e)); await db().ltrim(K.audit, 0, 4999); },
  nextId: async kind => kind + String(await db().incr(K.seq + kind)).padStart(3, '0'),
  setSeq: async (s, p) => { await db().set(K.seq + 'S', String(s)); await db().set(K.seq + 'P', String(p)); }
};
const svc = PROG.createService(store);

/* Authentification : jeton signé (8 h) portant le nom de l'administrateur, utilisé dans le journal. */
const secret = () => process.env.SESSION_SECRET || ('prog:' + (process.env.ADMIN_PASSWORD || ''));
const sign = p => crypto.createHmac('sha256', secret()).update(p).digest('base64url');
function makeToken(name) { const p = Buffer.from(JSON.stringify({ name, exp: Date.now() + 8 * 3600e3 })).toString('base64url'); return p + '.' + sign(p); }
function auth(token) {
  const [p, s] = String(token || '').split('.');
  if (!p || !s) fail('Connexion requise.');
  const a = Buffer.from(sign(p)), b = Buffer.from(s);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) fail('Session expirée. Reconnectez-vous.');
  const o = JSON.parse(Buffer.from(p, 'base64url').toString());
  if (Date.now() > o.exp) fail('Session expirée. Reconnectez-vous.');
  return o.name || 'Administrateur';
}
async function rateLimit(ip, bucket, max, sec) {
  const k = `${NS}:rl:${bucket}:${ip}:${Math.floor(Date.now() / 1000 / sec)}`;
  const n = await db().incr(k); if (n === 1) await db().expire(k, sec + 5);
  if (n > max) fail('Trop de tentatives. Patientez quelques minutes.');
}


/* Liaison avec la plateforme des résumés (appel de serveur à serveur, clé partagée) */
/* Soumission des résumés : même site, même base — appel direct du module api/resumes.js (plus de liaison par adresse ni de clé partagée). */
const RES = require('./resumes.js');
let CUR_SITE = process.env.SITE_URL || '';
async function abstractsCall(fn, ...args) {
  try { return await RES.internal(fn, { ip: 'interne', siteUrl: CUR_SITE }, ...args); }
  catch (e) { fail(e.message || String(e)); }
}

/* Inscriptions : vérification des communicants et envoi du badge par la plateforme des résumés */
const absRegFn = (ref, email) => abstractsCall('programmeRegLookup', ref, email);
function siteOf(req) { const h = req.headers['x-forwarded-host'] || req.headers.host; return process.env.SITE_URL || (h ? 'https://' + h : ''); }
async function mailBadge(ctx, r, b) {
  const c = b.congress, url = ctx.site + '/#badge/' + r.token, d = c.days || [];
  const when = d.length ? new Date(d[0].date + 'T12:00:00').toLocaleDateString('fr-FR', { day: 'numeric' }) + (d.length > 1 ? '–' + new Date(d[d.length - 1].date + 'T12:00:00').toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' }) : '') : '';
  const pay = r.amount === 0 ? 'Inscription gratuite.' : r.paid ? 'Montant réglé : ' + Number(r.amount).toLocaleString('fr-FR') + ' ' + b.currency + '.' : 'Montant à régler : ' + Number(r.amount).toLocaleString('fr-FR') + ' ' + b.currency + '. ' + b.payInfo;
  const text = `Bonjour ${[r.title, r.firstName, r.lastName].filter(Boolean).join(' ')},\n\nVotre inscription au ${c.name} est enregistrée.\n\nNuméro d'inscription : ${r.id}\nTarif : ${r.tarifLabel}\n${pay}\n\nVotre badge (à présenter à l'accueil, sur téléphone ou imprimé) :\n${url}\n\nLieu : ${[c.venue, c.city].filter(Boolean).join(', ')}${when ? '\nDates : ' + when : ''}\n\nAu plaisir de vous accueillir,`;
  try { await abstractsCall('programmeMail', r.email, `Votre inscription ${r.id} – ${c.short}`, text); return true; } catch (e) { console.error('mail badge', e.message); return false; }
}

/* ---- Communication : e-mails personnalisés aux inscrits (envoyés par le service d'e-mails de la plateforme des résumés) ---- */
const MAIL_BATCH = 5;
async function regMailSend(a, items) {
  if (!Array.isArray(items) || !items.length) fail('Aucun destinataire.');
  if (items.length > MAIL_BATCH) fail('Paquet trop gros : rechargez la page (Ctrl+F5).');
  const L = items.map(x => ({ to: String(x && x.to || '').trim().toLowerCase().slice(0, 160), subject: String(x && x.subject || '').slice(0, 200), text: String(x && x.text || '').slice(0, 5000) }));
  L.forEach(x => { if (!x.subject.trim()) fail('Objet vide.'); if (!x.text.trim()) fail('Texte vide.'); });
  try { return await abstractsCall('programmeMailBatch', L); }
  catch (e) {
    // Plateforme des résumés pas encore mise à jour : envoi un par un (ancienne action programmeMail).
    if (!/ancien fichier|ne répond pas comme|Action inconnue/i.test(e.message || '')) throw e;
    const out = [];
    for (const x of L) { try { await abstractsCall('programmeMail', x.to, x.subject, x.text); out.push({ to: x.to, ok: true }); } catch (err) { out.push({ to: x.to, ok: false, error: err.message }); } }
    return out;
  }
}
async function regMailLog(a, e) {
  e = e || {};
  const rec = { at: new Date().toISOString(), by: String(a || ''), subject: String(e.subject || '').slice(0, 200), body: String(e.body || '').slice(0, 5000), target: String(e.target || '').slice(0, 200),
    sent: +e.sent || 0, failed: +e.failed || 0, total: +e.total || 0, recipients: Array.isArray(e.recipients) ? e.recipients.slice(0, 1500).map(x => String(x).slice(0, 160)) : [] };
  await db().lpush(K.mails, JSON.stringify(rec)); await db().ltrim(K.mails, 0, 99); return true;
}
async function regMailHistory() { const L = await db().lrange(K.mails, 0, 99); return (L || []).map(x => { try { return typeof x === 'string' ? JSON.parse(x) : x; } catch (e) { return null; } }).filter(Boolean); }

/* ---- Évaluation des posters : lien personnel signé pour chaque évaluateur ---- */
const evalToken = pid => sign('peval:' + pid).slice(0, 22);
function evalCheck(pid, t) { pid = String(pid || ''); t = String(t || ''); const a = Buffer.from(evalToken(pid)), b = Buffer.from(t);
  if (!/^[A-Za-z0-9_-]{1,40}$/.test(pid) || a.length !== b.length || !crypto.timingSafeEqual(a, b)) fail('Lien d\'évaluation invalide. Utilisez le lien reçu par e-mail.'); return pid; }
async function evalData(pid) { const [C, S, P] = await Promise.all([store.getCongress(), store.sessions(), store.persons()]); return { C: PROG.fixVenue(C || PROG.defaultCongress()), S: S || [], P: P || [] }; }
/* Auteurs des résumés (pour la ligne « Co-auteurs » des attestations) : lus dans la plateforme des résumés, mis en cache */
async function absAuthors(refs) {
  const L = [...new Set((refs || []).map(r => String(r || '').toUpperCase().trim()).filter(r => /^[A-Z0-9-]{3,40}$/.test(r)))].slice(0, 600); if (!L.length) return {};
  const o = {}; const v = await db().hmget(K.coauth, ...L); L.forEach((r, i) => { const x = Array.isArray(v) ? v[i] : (v && v[r]); if (x != null) o[r] = String(x); });
  const miss = L.filter(r => !(r in o));
  for (let i = 0; i < miss.length; i += 60) { let res = []; try { res = await abstractsCall('programmeLookup', miss.slice(i, i + 60)); } catch (e) { break; }
    const put = {}; (res || []).forEach(a => { if (a && a.ref) { o[a.ref] = a.found ? String(a.auteurs || '') : ''; put[a.ref] = o[a.ref]; } }); if (Object.keys(put).length) await db().hset(K.coauth, put); }
  return o;
}
/* ---- Comité d'organisation : formulaire public (lien à code) pour enregistrer coordonnées et photo ---- */
const comiteCode = () => sign('comite:v1').slice(0, 12);
const cstr = (v, n) => String(v == null ? '' : v).replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, n);
async function comiteSubmit(ctx, code, d, photo) {
  await rateLimit(ctx.ip, 'comite', 30, 3600);
  const a = Buffer.from(comiteCode()), b = Buffer.from(String(code || '')); if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) fail('Lien invalide : utilisez le lien envoyé par le comité.');
  d = d || {}; const e = { title: cstr(d.title, 20), firstName: cstr(d.firstName, 80), lastName: cstr(d.lastName, 80), role: cstr(d.role, 120), commission: cstr(d.commission, 120), institution: cstr(d.institution, 200), city: cstr(d.city, 80),
    email: cstr(d.email, 160).toLowerCase(), phone: cstr(d.phone, 30), whatsapp: cstr(d.whatsapp, 30), note: cstr(d.note, 500), consent: !!d.consent };
  if (!e.firstName || !e.lastName) fail('Indiquez votre prénom et votre nom.');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e.email)) fail('Adresse e-mail invalide.');
  if (!e.phone) fail('Indiquez votre numéro de téléphone.');
  if (!e.consent) fail('Merci de cocher la case d\'accord.');
  const all = hObj(await db().hgetall(K.comite) || {}); let id = Object.keys(all).find(k => { try { return JSON.parse(all[k]).email === e.email; } catch (x) { return false; } });
  const prev = id ? JSON.parse(all[id]) : null; id = id || ('CM' + Date.now().toString(36) + crypto.randomBytes(2).toString('hex'));
  if (photo) { photo = String(photo); if (!/^data:image\/(png|jpeg);base64,[A-Za-z0-9+/=]+$/.test(photo)) fail('Photo invalide : utilisez une image JPEG ou PNG.'); if (photo.length > 450000) fail('Photo trop lourde.'); await db().hset(K.comimg, { [id]: photo }); }
  const rec = Object.assign({}, prev || {}, e, { id, photo: !!photo || !!(prev && prev.photo), at: new Date().toISOString(), created: (prev && prev.created) || new Date().toISOString() });
  await db().hset(K.comite, { [id]: JSON.stringify(rec) }); return { ok: true, updated: !!prev };
}
async function comiteList() { const o = hObj(await db().hgetall(K.comite) || {}); return Object.values(o).map(v => { try { return typeof v === 'string' ? JSON.parse(v) : v; } catch (e) { return null; } }).filter(Boolean); }

const attToken = (k, id) => sign('att:' + k + ':' + id).slice(0, 22);
async function attCongress() { const C = PROG.fixVenue(await store.getCongress() || PROG.defaultCongress()); return { congress: { name: C.name, short: C.short, venue: [C.venue, C.city].filter(Boolean).join(', '), city: C.city || 'Alger', days: (C.days || []).map(d => d.date) }, sign: C.attestSign || { on: true, name: 'Pr Younes Zebbiche', role: 'Président de la Société Algérienne de Cosmétologie' } }; }
async function evalGrades() { const raw = await db().hgetall(K.peval) || {}; const o = hObj(raw), out = []; Object.keys(o).forEach(k => { const [sid, poid, pid] = k.split('|'); let v = o[k]; try { v = typeof v === 'string' ? JSON.parse(v) : v; } catch (e) { return; } out.push(Object.assign({ sid, poid, pid }, v)); }); return out; }

/* ---- Images du livret PDF (logos des ministères et des sponsors, photo du président) ---- */
const IMG_MAX = 450000;
async function imgPut(a, id, data) {
  id = String(id || ''); if (!/^img_[a-z0-9]{6,40}$/.test(id)) fail('Identifiant d\'image invalide.');
  data = String(data || ''); if (!/^data:image\/(png|jpeg);base64,[A-Za-z0-9+/=]+$/.test(data)) fail('Image invalide : utilisez un fichier PNG ou JPEG.');
  if (data.length > IMG_MAX) fail('Image trop lourde après compression : choisissez une image plus petite.');
  await db().hset(K.imgs, { [id]: data }); return true;
}
async function imgGet(a, list) {
  const L = (Array.isArray(list) ? list : []).map(String).filter(x => /^img_[a-z0-9]{6,40}$/.test(x)).slice(0, 100); if (!L.length) return {};
  const v = await db().hmget(K.imgs, ...L), o = {};
  if (Array.isArray(v)) L.forEach((k, i) => { if (v[i]) o[k] = v[i]; }); else if (v && typeof v === 'object') L.forEach(k => { if (v[k]) o[k] = v[k]; });
  return o;
}
async function imgDel(a, id) { if (/^img_[a-z0-9]{6,40}$/.test(String(id || ''))) await db().hdel(K.imgs, String(id)); return true; }

/* ---- Programme PDF généré par l'administration (stocké en morceaux base64, servi par GET /api?pdf=1) ---- */
/* hgetall : selon le client Upstash (désérialisation automatique désactivée), le résultat est un objet ou une liste [champ, valeur, …]. */
/* Nettoyage générique d'un objet saisi dans l'administration : textes bornés, profondeur et tailles limitées */
function clipData(v, d) { if (d > 5) return null; if (v == null) return v === null ? null : undefined; if (typeof v === 'boolean') return v; if (typeof v === 'number') return isFinite(v) ? v : 0;
  if (typeof v === 'string') return v.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, ' ').slice(0, 4000);
  if (Array.isArray(v)) return v.slice(0, 300).map(x => clipData(x, d + 1));
  if (typeof v === 'object') { const o = {}; Object.keys(v).slice(0, 80).forEach(k => { if (/^[A-Za-z0-9_.-]{1,40}$/.test(k)) { const x = clipData(v[k], d + 1); if (x !== undefined) o[k] = x; } }); return o; } return undefined; }
const hObj = h => { if (!h) return {}; if (Array.isArray(h)) { const o = {}; for (let i = 0; i + 1 < h.length; i += 2) o[String(h[i])] = h[i + 1]; return o; } return h; };
async function pdfMeta() { const v = await db().get(K.pdfMeta); return v ? (typeof v === 'string' ? JSON.parse(v) : v) : null; }
const PDF_MAX_CHUNKS = 40, PDF_MAX_CHUNK = 1000000;
async function pdfUpload(a, uploadId, i, n, b64, info) {
  uploadId = String(uploadId || '').replace(/[^a-z0-9]/gi, '').slice(0, 24); i = +i; n = +n;
  if (!uploadId || !(n >= 1 && n <= PDF_MAX_CHUNKS) || !(i >= 0 && i < n)) fail('Envoi du PDF invalide.');
  if (typeof b64 !== 'string' || !b64.length) fail('Morceau de PDF vide : rechargez la page (Ctrl+F5) puis relancez la génération.');
  if (b64.length > PDF_MAX_CHUNK) fail('Morceau de PDF trop gros (' + b64.length + ' caractères) : la page utilise une ancienne version. Rechargez-la complètement (Ctrl+F5, ou fermez et rouvrez l\'application), puis relancez la génération.');
  if (/[^A-Za-z0-9+/=]/.test(b64)) fail('Morceau de PDF illisible : rechargez la page (Ctrl+F5) puis relancez la génération.');
  const stage = `${NS}:pdf:stage:${uploadId}`;
  await db().hset(stage, { [String(i)]: b64 }); await db().expire(stage, 3600);
  if (i < n - 1) return { received: i + 1, total: n };
  const parts = hObj(await db().hgetall(stage));
  for (let k = 0; k < n; k++) if (!parts[String(k)]) fail('PDF incomplet : relancez la génération.');
  const head = Buffer.from(String(parts['0']).slice(0, 8), 'base64').toString('latin1');
  if (!head.startsWith('%PDF')) fail('Le fichier envoyé n\'est pas un PDF.');
  const size = Object.values(parts).reduce((t, x) => t + Math.floor(String(x).length * 3 / 4), 0);
  await db().rename(stage, K.pdfData);
  const meta = { id: uploadId, at: new Date().toISOString(), by: a, size, chunks: n,
    source: info && info.source === 'tout' ? 'tout' : 'publie', sessions: Math.max(0, +(info && info.sessions) || 0), title: String(info && info.title || '').slice(0, 200) };
  await db().set(K.pdfMeta, JSON.stringify(meta));
  return meta;
}
async function pdfDelete() { await db().del(K.pdfData); await db().del(K.pdfMeta); return true; }
async function servePdf(req, res, q) {
  const meta = await pdfMeta(); const C = (await store.getCongress()) || PROG.defaultCongress();
  let admin = false; if (q.get('t')) { try { auth(q.get('t')); admin = true; } catch (e) { admin = false; } }
  if (!meta || (!C.pdfPublic && !admin)) { res.setHeader('Content-Type', 'text/plain; charset=utf-8'); return res.status(404).send('Programme PDF non disponible.'); }
  const parts = hObj(await db().hgetall(K.pdfData));
  const buf = Buffer.concat(Array.from({ length: meta.chunks }, (_, k) => Buffer.from(String(parts[String(k)] || ''), 'base64')));
  const name = 'programme-' + String(C.short || 'congres').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '').toLowerCase() + '.pdf';
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', (q.get('dl') ? 'attachment' : 'inline') + '; filename="' + name + '"');
  res.setHeader('Content-Length', String(buf.length));
  // Cache CDN Vercel : le PDF public n'est lu qu'une fois par heure dans la base (économise le quota Upstash)
  res.setHeader('Cache-Control', admin ? 'private, no-store' : 'public, max-age=300, s-maxage=3600, stale-while-revalidate=86400');
  return res.status(200).send(buf);
}


/* =====================================================================
   PORTAIL SPONSORS : compte sponsor, composition du palier, choix des stands sur le plan, contrat
   ===================================================================== */
const KSP = { acc: `${NS}:spacc`, stands: `${NS}:stands` };
const SP_LOCKED = ['Confirmée', 'Payée', 'Annulée'];
const spHash = (pwd, salt) => crypto.scryptSync(String(pwd), salt, 32).toString('hex');
function spTokenMake(acc) { const p = Buffer.from(JSON.stringify({ k: 'sp', aid: acc.id, sid: acc.sponsorId, email: acc.email, exp: Date.now() + 12 * 3600e3 })).toString('base64url'); return 'sp.' + p + '.' + sign('sp.' + p); }
function spAuth(t) { const m = /^sp\.([^.]+)\.([^.]+)$/.exec(String(t || '')); if (!m) fail('Connectez-vous à votre espace sponsor.');
  const a = Buffer.from(sign('sp.' + m[1])), b = Buffer.from(m[2]); if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) fail('Session expirée : reconnectez-vous.');
  const o = JSON.parse(Buffer.from(m[1], 'base64url').toString()); if (o.k !== 'sp' || Date.now() > o.exp) fail('Session expirée : reconnectez-vous.'); return o; }
const spGetRec = async id => parse(await db().hget(K.sponreq, String(id)));
const spPutRecS = async r => { r.at = new Date().toISOString(); await db().hset(K.sponreq, { [r.id]: JSON.stringify(r) }); return r; };
async function spCatData() { const d = parse(await db().get(K.spons)) || {}; return { d, c: PROG.spCat(d.catalog) }; }
async function standMap() { return Object.fromEntries(Object.entries(hObj(await db().hgetall(KSP.stands) || {})).map(([k, v]) => [k, parse(v) || {}])); }
function spPublicRec(r) { const o = { ...r }; delete o.notes; delete o.paid; delete o.paidDate; delete o.payMode; delete o.by; return o; }
async function spMeData(o) { const [r, { d, c }, M, C] = await Promise.all([spGetRec(o.sid), spCatData(), standMap(), store.getCongress()]); if (!r) fail('Fiche sponsor introuvable : contactez le comité d’organisation.');
  const occ = {}; Object.keys(PROG.STAND_PLAN.stands).forEach(id => { const x = M[id]; occ[id] = !x || !x.sid ? 'libre' : x.sid === r.id ? 'moi' : x.sid === '__bloc' ? 'bloque' : 'pris'; });
  const cg = PROG.fixVenue(C || PROG.defaultCongress());
  return { sponsor: spPublicRec(r), catalog: { periods: c.periods, options: c.options, tiers: c.tiers }, current: (PROG.spPeriodOf(c) || {}).id, contract: d.contract || null, occ, need: PROG.standNeed(c, r.sel, r.standsNeed), standChoice: !!r.standChoice, locked: SP_LOCKED.includes(r.status),
    congress: { name: cg.name, short: cg.short, days: cg.days, city: cg.city || 'Alger', venue: cg.venue || '' } }; }
async function spContractNo(r, d) { if (r.contractNo) return; const pre = ((d.contract || {}).prefix) || 'ASCo/ICC27/SP'; const all = Object.values(hObj(await db().hgetall(K.sponreq) || {})).map(parse).filter(Boolean); let mx = 0;
  all.forEach(x => { const m = /(\d+)\s*$/.exec(x.contractNo || ''); if (m) mx = Math.max(mx, +m[1]); }); r.contractNo = pre + '/' + String(mx + 1).padStart(3, '0'); r.contractDate = new Date().toISOString().slice(0, 10); }
async function spMail(to, subject, text) { try { await abstractsCall('programmeMail', to, subject, text); return true; } catch (e) { console.error('mail sponsor', e.message); return false; } }
const SPONSOR_API = {
  spAccCreate: async (ctx, x) => { await rateLimit(ctx.ip, 'spacc', 6, 3600); x = x || {}; const { d, c } = await spCatData(); if (d.publicOpen === false) fail('Les inscriptions des sponsors en ligne sont fermées. Contactez le comité d’organisation.');
    const r = PROG.cleanSponsorRequest(Object.assign({}, x, { sel: { surface: 's6' } }), c); const pwd = String(x.password || '');
    if (pwd.length < 8 || !/[A-Za-z]/.test(pwd) || !/\d/.test(pwd)) fail('Mot de passe : 8 caractères au moins, avec des lettres et des chiffres.');
    if (await db().hget(KSP.acc, r.email)) fail('Un compte sponsor existe déjà avec cette adresse e-mail : connectez-vous.');
    const sid = 'SP' + Date.now().toString(36) + crypto.randomBytes(2).toString('hex'), salt = crypto.randomBytes(16).toString('hex');
    const acc = { id: 'SA' + crypto.randomBytes(6).toString('hex'), email: r.email, salt, ph: spHash(pwd, salt), sponsorId: sid, created: new Date().toISOString() };
    const rec = Object.assign(r, { id: sid, num: 'SP-' + String(await db().incr(K.sponseq)).padStart(3, '0'), status: 'Compte créé', date: new Date().toISOString().slice(0, 10), sel: {}, tier: '', total: 0, source: 'compte sponsor', accountId: acc.id, stands: [], standChoice: false });
    if (!(await db().hsetnx(KSP.acc, acc.email, JSON.stringify(acc)))) fail('Un compte sponsor existe déjà avec cette adresse e-mail : connectez-vous.');
    await spPutRecS(rec); const C = PROG.fixVenue(await store.getCongress() || PROG.defaultCongress());
    spMail(acc.email, `Votre espace sponsor – ${C.short}`, `Bonjour ${r.contact},\n\nL'espace sponsor de ${r.company} pour le ${C.name} est créé (dossier ${rec.num}).\n\nConnectez-vous pour composer votre palier, choisir vos stands sur le plan et télécharger votre contrat :\n${ctx.site}/icc#sponsors\n\nIdentifiant : ${acc.email}\n\nLe comité d'organisation`);
    return { token: spTokenMake(acc), num: rec.num }; },
  spLogin: async (ctx, email, pwd) => { await rateLimit(ctx.ip, 'splogin', 12, 900); const acc = parse(await db().hget(KSP.acc, String(email || '').trim().toLowerCase()));
    if (!acc || spHash(pwd || '', acc.salt) !== acc.ph) fail('E-mail ou mot de passe incorrect.'); return { token: spTokenMake(acc) }; },
  spMe: async (ctx, tok) => spMeData(spAuth(tok)),
  spSaveComp: async (ctx, tok, x) => { const o = spAuth(tok); await rateLimit(ctx.ip, 'spcomp', 40, 3600); const r = await spGetRec(o.sid); if (!r) fail('Fiche introuvable.'); if (SP_LOCKED.includes(r.status)) fail('Votre dossier est confirmé : contactez le comité pour toute modification.');
    const { d, c } = await spCatData(); x = x || {}; const clean = PROG.cleanSponsorRequest(Object.assign({}, r, { tier: x.tier, sel: x.sel }), c), pe = PROG.spPeriodOf(c) || {};
    const prevNeed = PROG.standNeed(c, r.sel, r.standsNeed); r.tier = clean.tier; r.sel = clean.sel; r.period = pe.id; r.total = PROG.spQuote(c, r.sel, pe.id).total; r.compAt = new Date().toISOString(); r.status = r.status === 'Compte créé' ? 'Reçue' : 'Modifié';
    const need = PROG.standNeed(c, r.sel, r.standsNeed);
    if (need !== prevNeed && (r.stands || []).length) { const M = await standMap(); for (const id of r.stands) if (M[id] && M[id].sid === r.id) await db().hdel(KSP.stands, id); r.stands = []; r.emplacements = ''; r.standsAt = ''; }
    if (!need || !r.standChoice) await spContractNo(r, d);
    await spPutRecS(r); return spMeData(o); },
  spInfo: async (ctx, tok, x) => { const o = spAuth(tok); const r = await spGetRec(o.sid); if (!r) fail('Fiche introuvable.'); x = x || {}; const s = (v, n) => String(v == null ? '' : v).replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, n);
    ['company', 'brand', 'legalForm', 'address', 'rc', 'nif', 'rep', 'repTitle', 'contact', 'fonction', 'phone', 'site', 'secteur'].forEach(k => { if (k in x) r[k] = s(x[k], k === 'address' ? 300 : 160); });
    if (!r.company) fail('Indiquez la raison sociale.'); if (!r.contractNo && r.compAt) { const { d, c } = await spCatData(); if (!PROG.standNeed(c, r.sel, r.standsNeed) || !r.standChoice || (r.stands || []).length) await spContractNo(r, d); } await spPutRecS(r); return spMeData(o); },
  spPickStands: async (ctx, tok, ids) => { const o = spAuth(tok); await rateLimit(ctx.ip, 'sppick', 30, 3600); const r = await spGetRec(o.sid); if (!r) fail('Fiche introuvable.');
    if (SP_LOCKED.includes(r.status)) fail('Votre dossier est confirmé : contactez le comité pour changer d’emplacement.'); if (!r.compAt) fail('Validez d’abord la composition de votre palier.'); if (!r.standChoice) fail('Le choix de votre stand vous sera communiqué dans les plus brefs délais par le comité d’organisation.');
    const { d, c } = await spCatData(), need = PROG.standNeed(c, r.sel, r.standsNeed); if (!need) fail('Votre composition ne comprend pas de stand.');
    const L = PROG.standsCheck(ids, need), M = await standMap(), busy = L.filter(id => M[id] && M[id].sid && M[id].sid !== r.id);
    if (busy.length) fail('Déjà réservé(s) : ' + busy.join(', ') + '. Choisissez d’autres stands.');
    const got = [];
    for (const id of L) { if (M[id] && M[id].sid === r.id) continue; const ok = await db().hsetnx(KSP.stands, id, JSON.stringify({ sid: r.id, at: new Date().toISOString(), by: 'sponsor' }));
      if (!ok) { for (const g of got) await db().hdel(KSP.stands, g); fail('Le stand ' + id + ' vient d’être réservé par un autre sponsor : choisissez-en un autre.'); } got.push(id); }
    for (const id of (r.stands || [])) if (!L.includes(id) && M[id] && M[id].sid === r.id) await db().hdel(KSP.stands, id);
    r.stands = L; r.emplacements = L.join(', '); r.standsAt = new Date().toISOString(); if (r.status === 'Reçue' || r.status === 'Modifié') r.status = 'En cours'; await spContractNo(r, d); await spPutRecS(r);
    const C = PROG.fixVenue(await store.getCongress() || PROG.defaultCongress()); spMail(r.email, `Stands réservés ${r.emplacements} – ${C.short}`, `Bonjour ${r.contact},\n\nVos stands ${r.emplacements} sont réservés pour ${r.company} (contrat ${r.contractNo}).\nTéléchargez votre contrat depuis votre espace sponsor : ${ctx.site}/icc#sponsors\n\nLa réservation devient définitive à la signature du contrat et au règlement.\n\nLe comité d'organisation`);
    return spMeData(o); },
  spRelease: async (ctx, tok) => { const o = spAuth(tok); const r = await spGetRec(o.sid); if (!r) fail('Fiche introuvable.'); if (SP_LOCKED.includes(r.status)) fail('Dossier confirmé : contactez le comité.'); if (!r.standChoice) fail('Contactez le comité d’organisation pour modifier votre emplacement.'); const M = await standMap();
    for (const id of (r.stands || [])) if (M[id] && M[id].sid === r.id) await db().hdel(KSP.stands, id); r.stands = []; r.emplacements = ''; r.standsAt = ''; await spPutRecS(r); return spMeData(o); },
  spPwdReset: async (ctx, email) => { await rateLimit(ctx.ip, 'sprst', 5, 3600); email = String(email || '').trim().toLowerCase(); const acc = parse(await db().hget(KSP.acc, email)); if (!acc) return { ok: true };
    const t = crypto.randomBytes(18).toString('base64url'); await db().set(`${NS}:sprst:${t}`, acc.email, { ex: 7200 }); await spMail(acc.email, 'Réinitialisation du mot de passe – espace sponsor', `Bonjour,\n\nPour choisir un nouveau mot de passe (lien valable 2 heures) :\n${ctx.site}/icc#sponsors/reset/${t}\n\nSi vous n'êtes pas à l'origine de cette demande, ignorez ce message.`); return { ok: true }; },
  spPwdSet: async (ctx, t, pwd) => { await rateLimit(ctx.ip, 'sprst2', 10, 3600); const email = await db().get(`${NS}:sprst:${String(t || '').slice(0, 60)}`); if (!email) fail('Lien expiré : refaites une demande.');
    if (String(pwd || '').length < 8 || !/[A-Za-z]/.test(pwd) || !/\d/.test(pwd)) fail('Mot de passe : 8 caractères au moins, avec des lettres et des chiffres.'); const acc = parse(await db().hget(KSP.acc, String(email)));
    acc.salt = crypto.randomBytes(16).toString('hex'); acc.ph = spHash(pwd, acc.salt); await db().hset(KSP.acc, { [acc.email]: JSON.stringify(acc) }); await db().del(`${NS}:sprst:${t}`); return { token: spTokenMake(acc) }; }
};
const SPONSOR_ADMIN = {
  standsAll: async () => standMap(),
  standSet: async (a, id, target) => { id = String(id || '').toUpperCase(); if (!PROG.STAND_PLAN.stands[id]) fail('Stand inconnu.'); target = String(target || ''); const M = await standMap(), prev = M[id] && M[id].sid;
    if (prev && prev !== '__bloc' && prev !== target) { const pr = await spGetRec(prev); if (pr) { pr.stands = (pr.stands || []).filter(x => x !== id); pr.emplacements = pr.stands.join(', '); await spPutRecS(pr); } }
    if (!target) await db().hdel(KSP.stands, id);
    else { if (target !== '__bloc') { const r = await spGetRec(target); if (!r) fail('Sponsor introuvable.'); r.stands = [...new Set([...(r.stands || []), id])].sort(); r.emplacements = r.stands.join(', '); r.standsAt = r.standsAt || new Date().toISOString(); await spPutRecS(r); }
      await db().hset(KSP.stands, { [id]: JSON.stringify({ sid: target, at: new Date().toISOString(), by: a }) }); }
    await store.addAudit({ at: new Date().toISOString(), by: a, action: 'stand', target: 'stand', label: id + ' → ' + (target === '__bloc' ? 'bloqué' : target || 'libre'), changes: [] }); return standMap(); },
  spAccounts: async () => Object.values(hObj(await db().hgetall(KSP.acc) || {})).map(parse).filter(Boolean).map(x => ({ email: x.email, sponsorId: x.sponsorId, created: x.created }))
};

const PUBLIC = {
  ...SPONSOR_API,
  getPublic: async () => { const d = await svc.getPublic(); d.congress.codeRequired = !!process.env.PROPOSAL_CODE;
    const m = d.congress.pdfPublic ? await pdfMeta() : null; d.congress.pdf = m ? { at: m.at, size: m.size } : null; return d; },
  submitProposal: async (ctx, input, code) => {
    fail('La rubrique « Proposer une session » n\'est plus disponible.');
    await rateLimit(ctx.ip, 'prop', 20, 3600);
    const real = process.env.PROPOSAL_CODE;
    if (real) { const h = x => crypto.createHash('sha256').update(String(x || '').trim()).digest(); if (!crypto.timingSafeEqual(h(code), h(real))) fail('Code d\'accès incorrect. Il vous a été communiqué par la FAP.'); }
    return svc.submitProposal(input);
  },
  regLookup: async (ctx, ref, email) => { await rateLimit(ctx.ip, 'reglk', 30, 3600); return svc.regLookup(ref, email, absRegFn); },
  register: async (ctx, input) => {
    await rateLimit(ctx.ip, 'reg', 15, 3600);
    const out = await svc.register(input, input && input.abstractRef ? absRegFn : null);
    out.mailSent = await mailBadge(ctx, out.reg, out.badge); return { badge: out.badge, mailSent: out.mailSent };
  },
  attestGet: async (ctx, kind, id, t) => { await rateLimit(ctx.ip, 'att', 200, 600); kind = String(kind || ''); id = String(id || '');
    const a = Buffer.from(attToken(kind, id)), b = Buffer.from(String(t || '')); if (!/^[A-Za-z0-9_-]{1,64}$/.test(id) || a.length !== b.length || !crypto.timingSafeEqual(a, b)) fail('Lien d\'attestation invalide.');
    if (kind === 'participant') return Object.assign(PROG.attestInfo(kind, id, {}, await store.getReg(id)), await attCongress());
    const [S, P, C] = await Promise.all([store.sessions(), store.persons(), store.getCongress()]); const info = PROG.attestInfo(kind, id, { sessions: S || [], persons: P || [], congress: C || PROG.defaultCongress() });
    if (info.ref) { try { const A = await absAuthors([info.ref]); info.coauthors = PROG.coauthorLine(A[info.ref], info.last, info.first); } catch (e) {} }
    try { const nt = await db().hget(K.attnote, kind + ':' + id); if (nt) info.note = String(nt); } catch (e) {}
    return Object.assign(info, await attCongress()); },
  comiteSubmit: (ctx, code, d, photo) => comiteSubmit(ctx, code, d, photo),
  comiteCheck: async (ctx, code) => { await rateLimit(ctx.ip, 'comchk', 120, 3600); const a = Buffer.from(comiteCode()), b = Buffer.from(String(code || '')); const C = PROG.fixVenue(await store.getCongress() || PROG.defaultCongress()); return { ok: a.length === b.length && crypto.timingSafeEqual(a, b), congress: { name: C.name, short: C.short } }; },
  evalGet: async (ctx, pid, t) => { await rateLimit(ctx.ip, 'evg', 300, 600); evalCheck(pid, t); const { C, S, P } = await evalData(); const v = PROG.evalView(C, S, P, pid);
    const mine = (await evalGrades()).filter(g => g.pid === pid), g = {}; mine.forEach(x => g[x.sid + '|' + x.poid] = { present: x.present, score: x.score, comment: x.comment || '', at: x.at }); v.grades = g; return v; },
  evalSave: async (ctx, pid, t, sid, poid, grade) => { await rateLimit(ctx.ip, 'evs', 1500, 600); evalCheck(pid, t); const { C, S, P } = await evalData();
    if (C.posterEvalOpen === false) fail('L\'évaluation des posters est clôturée.');
    const ses = S.find(x => x.id === sid && x.type === 'posters' && (x.evaluators || []).includes(pid)); if (!ses) fail('Vous n\'êtes pas évaluateur de cette session.');
    if (!(ses.posters || []).some(p => p.id === poid)) fail('Poster introuvable dans cette session.');
    const g = Object.assign(PROG.cleanGrade(grade), { at: new Date().toISOString() }); void P;
    await db().hset(K.peval, { [sid + '|' + poid + '|' + pid]: JSON.stringify(g) }); return g; },
  sponCatalog: async () => { const d = parse(await db().get(K.spons)) || {}; const c = PROG.spCat(d.catalog), C = await store.getCongress() || PROG.defaultCongress();
    return { catalog: { periods: c.periods, options: c.options, tiers: c.tiers }, current: (PROG.spPeriodOf(c) || {}).id || '', open: d.publicOpen !== false, congress: { name: C.name, short: C.short, days: (C.days || []).map(x => x.date), city: C.city || 'Alger' } }; },
  sponRequest: async (ctx, input) => { await rateLimit(ctx.ip, 'spreq', 8, 3600); const d = parse(await db().get(K.spons)) || {};
    if (d.publicOpen === false) fail('Les demandes de sponsoring en ligne sont fermées. Contactez le comité d\'organisation.');
    const c = PROG.spCat(d.catalog), r = PROG.cleanSponsorRequest(input, c), pe = PROG.spPeriodOf(c) || {}, q = PROG.spQuote(c, r.sel, pe.id);
    const rec = Object.assign(r, { id: 'SP' + Date.now().toString(36) + crypto.randomBytes(2).toString('hex'), num: 'SP-' + String(await db().incr(K.sponseq)).padStart(3, '0'), status: 'Reçue', date: new Date().toISOString().slice(0, 10), period: pe.id || '', total: q.total, source: 'en ligne', at: new Date().toISOString(), by: 'formulaire public' });
    await db().hset(K.sponreq, { [rec.id]: JSON.stringify(rec) });
    const C = await store.getCongress() || PROG.defaultCongress(), fmt = n => String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
    const text = `Bonjour ${r.contact},\n\nNous avons bien reçu la demande de sponsoring de ${r.company} pour le ${C.name} (${C.short}).\n\nNuméro de demande : ${rec.num}\nPériode tarifaire : ${pe.label || '—'}\n` + q.lines.map(l => `• ${l.kindLabel} : ${l.label} — ${fmt(l.price)} DA`).join('\n') + `\nTotal estimé : ${fmt(q.total)} DA\n\nUn membre du comité d'organisation vous contactera pour confirmer la disponibilité et établir le contrat.\n\nCordialement,\nLe comité d'organisation — ${C.short}`;
    let mailSent = false; try { await abstractsCall('programmeMail', r.email, `Demande de sponsoring ${rec.num} – ${C.short}`, text); mailSent = true; } catch (e) { console.error('mail sponsor', e.message); }
    return { num: rec.num, total: q.total, period: pe.label || '', mailSent }; },
  getBadge: async (ctx, token) => { await rateLimit(ctx.ip, 'badge', 120, 600); return svc.getBadge(token); },
  login: async (ctx, pw, name) => {
    const real = process.env.ADMIN_PASSWORD;
    if (!real) fail('Mot de passe administrateur non configuré (variable ADMIN_PASSWORD).');
    await rateLimit(ctx.ip, 'login', 10, 900);
    const h = x => crypto.createHash('sha256').update(String(x)).digest();
    if (!crypto.timingSafeEqual(h(pw), h(real))) fail('Mot de passe incorrect.');
    const n = String(name || '').trim().slice(0, 80) || 'Administrateur';
    return { token: makeToken(n), name: n };
  }
};
const ADMIN = {
  ...SPONSOR_ADMIN,
  getState: (a) => svc.getState(300),
  saveCongress: (a, c) => svc.saveCongress(a, c),
  saveSession: (a, s, v) => svc.saveSession(a, s, v),
  importSessions: (a, l) => svc.importSessions(a, l),
  deleteSession: (a, id) => svc.deleteSession(a, id),
  setStatus: (a, id, st) => svc.setStatus(a, id, st),
  setVisible: (a, id, v) => svc.setVisible(a, id, v),
  publishMany: (a, ids) => svc.publishMany(a, ids),
  savePerson: (a, p) => svc.savePerson(a, p),
  deletePerson: (a, id) => svc.deletePerson(a, id),
  mergePersons: (a, k, d) => svc.mergePersons(a, k, d),
  swapSessions: (a, x, y, v, f) => svc.swapSessions(a, x, y, v, f),
  renumber: (a) => svc.renumber(a),
  setProposalStatus: (a, id, st, note) => svc.setProposalStatus(a, id, st, note),
  deleteProposal: (a, id) => svc.deleteProposal(a, id),
  importProposal: (a, id, target) => svc.importProposal(a, id, target),
  importAbstracts: async (a, refs) => svc.linkAbstracts(a, await abstractsCall('programmeLookup', refs)),
  abstractSessions: () => abstractsCall('programmeSessions'),
  registerOnSite: async (a, input, ctx) => { const out = await svc.register(input, input && input.abstractRef ? absRegFn : null, a); out.mailSent = input.sendMail ? await mailBadge(ctx, out.reg, out.badge) : false; return out; },
  regLookupAdmin: (a, ref, email) => svc.regLookup(ref, email, absRegFn),
  updateReg: (a, id, input) => svc.updateReg(a, id, input),
  setRegPayment: (a, id, paid, mode) => svc.setRegPayment(a, id, paid, mode),
  checkIn: (a, key, undo) => svc.checkIn(a, key, undo),
  setRegStatus: (a, id, st) => svc.setRegStatus(a, id, st),
  deleteReg: (a, id) => svc.deleteReg(a, id),
  resendBadge: async (a, id, ctx) => { const r = await store.getReg(id); if (!r) fail('Inscription introuvable.'); const C = (await store.getCongress()) || PROG.defaultCongress(); const ok = await mailBadge(ctx, r, PROG.badgeView(r, C)); if (!ok) fail('Envoi impossible : vérifiez la liaison avec la plateforme des résumés (ABSTRACTS_URL, ABSTRACTS_LINK_KEY) et la configuration e-mail de celle-ci.'); return true; },
  evalResults: () => evalGrades(),
  attestAuthors: (a, refs) => absAuthors(refs),
  /* Suivi de l'envoi des attestations (par attestation) et liste des participants effectifs */
  comiteLink: () => comiteCode(),
  comiteList: () => comiteList(),
  comitePhotos: async (a, ids) => { const L = (Array.isArray(ids) ? ids : []).map(String).filter(x => /^CM[a-z0-9]{4,30}$/.test(x)).slice(0, 200); if (!L.length) return {}; const v = await db().hmget(K.comimg, ...L), o = {}; L.forEach((k, i) => { const x = Array.isArray(v) ? v[i] : (v && v[k]); if (x) o[k] = x; }); return o; },
  comiteDelete: async (a, id) => { id = String(id || ''); await db().hdel(K.comite, id); await db().hdel(K.comimg, id); return true; },
  comiteSave: async (a, rec) => { const id = String(rec && rec.id || ''); const o = hObj(await db().hgetall(K.comite) || {}); if (!o[id]) fail('Fiche introuvable.'); const prev = JSON.parse(o[id]); const n = Object.assign(prev, { title: cstr(rec.title, 20), firstName: cstr(rec.firstName, 80), lastName: cstr(rec.lastName, 80), role: cstr(rec.role, 120), commission: cstr(rec.commission, 120), institution: cstr(rec.institution, 200), city: cstr(rec.city, 80), email: cstr(rec.email, 160).toLowerCase(), phone: cstr(rec.phone, 30), whatsapp: cstr(rec.whatsapp, 30), order: +rec.order || 0 }); await db().hset(K.comite, { [id]: JSON.stringify(n) }); return n; },
  /* Mention complémentaire par attestation (ex. encadreur, n° de poster) */
  /* Logistique des intervenants (visa, billet/transfert, hôtel) et sponsoring : données privées, réservées à l'administration */
  logiAll: async () => { const o = hObj(await db().hgetall(K.logi) || {}), r = {}; Object.keys(o).forEach(k => { const v = parse(o[k]); if (v) r[k] = v; }); return r; },
  logiSet: async (a, pid, rec) => { pid = String(pid || ''); if (!/^[A-Za-z0-9_-]{1,40}$/.test(pid)) fail('Intervenant inconnu.'); if (!rec) { await db().hdel(K.logi, pid); return null; }
    const v = clipData(rec, 0); v.at = new Date().toISOString(); v.by = a; const j = JSON.stringify(v); if (j.length > 20000) fail('Fiche logistique trop volumineuse.'); await db().hset(K.logi, { [pid]: j }); return v; },
  sponGet: async () => { const d = parse(await db().get(K.spons)) || {}; let H = hObj(await db().hgetall(K.sponreq) || {});
    if (Array.isArray(d.sponsors) && d.sponsors.length && !Object.keys(H).length) { const m = {}; d.sponsors.forEach(x => { if (x && x.id) m[x.id] = JSON.stringify(x); }); if (Object.keys(m).length) await db().hset(K.sponreq, m); H = m; }
    delete d.sponsors; d.sponsors = Object.values(H).map(parse).filter(Boolean); return d; },
  sponSet: async (a, d) => { d = Object.assign({}, d || {}); delete d.sponsors; const v = clipData(d, 0); v.at = new Date().toISOString(); v.by = a; const j = JSON.stringify(v); if (j.length > 400000) fail('Données de sponsoring trop volumineuses.'); await db().set(K.spons, j); return v; },
  sponPut: async (a, rec) => { const v = clipData(rec || {}, 0); if (!v.id || !/^[A-Za-z0-9_-]{1,40}$/.test(v.id)) fail('Sponsor invalide.');
    if (!v.num) v.num = 'SP-' + String(await db().incr(K.sponseq)).padStart(3, '0'); v.at = new Date().toISOString(); v.by = a; const j = JSON.stringify(v); if (j.length > 30000) fail('Fiche sponsor trop volumineuse.');
    await db().hset(K.sponreq, { [v.id]: j }); return v; },
  sponDel: async (a, id) => { id = String(id || ''); const M = await standMap(); for (const [k, v] of Object.entries(M)) if (v && v.sid === id) await db().hdel(KSP.stands, k); await db().hdel(K.sponreq, id); return true; },
  /* Prospection des sponsors : entreprises ciblées, contacts, état, journal des échanges */
  prosAll: async () => hAll(K.prospects),
  prosPut: async (a, rec) => { const v = clipData(rec || {}, 0); if (!v.id || !/^[A-Za-z0-9_-]{1,40}$/.test(v.id)) fail('Prospect invalide.');
    if (!v.num) v.num = 'PR-' + String(await db().incr(K.prosseq)).padStart(3, '0'); v.at = new Date().toISOString(); v.by = a; const j = JSON.stringify(v); if (j.length > 60000) fail('Fiche prospect trop volumineuse.');
    await db().hset(K.prospects, { [v.id]: j }); return v; },
  prosBulk: async (a, list) => { if (!Array.isArray(list) || list.length > 500) fail('Liste invalide.'); const out = [];
    for (const rec of list) { const v = clipData(rec || {}, 0); if (!v.id || !/^[A-Za-z0-9_-]{1,40}$/.test(v.id)) continue; if (!v.num) v.num = 'PR-' + String(await db().incr(K.prosseq)).padStart(3, '0'); v.at = new Date().toISOString(); v.by = a; out.push(v); }
    if (out.length) await db().hset(K.prospects, Object.fromEntries(out.map(v => [v.id, JSON.stringify(v)]))); return out; },
  prosDel: async (a, id) => { await db().hdel(K.prospects, String(id || '')); return true; },
  attNotes: async () => hObj(await db().hgetall(K.attnote) || {}),
  attNoteSet: async (a, kind, id, text) => { if (!PROG.ATTEST[kind]) fail('Type d\'attestation inconnu.'); id = String(id || ''); if (!/^[A-Za-z0-9_-]{1,64}$/.test(id)) fail('Attestation inconnue.');
    const t = String(text || '').replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, 300); if (t) await db().hset(K.attnote, { [kind + ':' + id]: t }); else await db().hdel(K.attnote, kind + ':' + id); return t; },
  attStatus: async () => { const o = hObj(await db().hgetall(K.attsent) || {}), r = {}; Object.keys(o).forEach(k => { try { r[k] = typeof o[k] === 'string' ? JSON.parse(o[k]) : o[k]; } catch (e) {} }); return r; },
  attMark: async (a, kind, list, channel) => { if (!PROG.ATTEST[kind]) fail('Type d\'attestation inconnu.'); const suf = channel === 'wa' ? ':wa' : ''; const put = {}; (Array.isArray(list) ? list : []).slice(0, 200).forEach(x => { const id = String(x && x.id || ''); if (!/^[A-Za-z0-9_-]{1,64}$/.test(id)) return;
    put[kind + ':' + id + suf] = JSON.stringify({ st: x.ok ? 'envoye' : 'echec', at: new Date().toISOString(), to: String(x.to || '').slice(0, 160), err: x.ok ? '' : String(x.error || '').slice(0, 300), by: String(a || '') }); });
    if (Object.keys(put).length) await db().hset(K.attsent, put); return true; },
  attPartGet: async () => Object.keys(hObj(await db().hgetall(K.attpart) || {})),
  attPartSet: async (a, ids, replace) => { const L = (Array.isArray(ids) ? ids : []).map(String).filter(x => /^[A-Za-z0-9_-]{1,40}$/.test(x)).slice(0, 5000);
    if (replace) await db().del(K.attpart); for (let i = 0; i < L.length; i += 500) { const put = {}; L.slice(i, i + 500).forEach(id => put[id] = '1'); await db().hset(K.attpart, put); } return L.length; },
  attestTokens: (a, kind, ids) => { if (!PROG.ATTEST[kind]) fail('Type d\'attestation inconnu.'); const o = {}; (Array.isArray(ids) ? ids : []).slice(0, 3000).forEach(id => { id = String(id); if (/^[A-Za-z0-9_-]{1,64}$/.test(id)) o[id] = attToken(kind, id); }); return o; },
  evalLinks: async () => { const S = await store.sessions() || [], o = {}; S.filter(s => s.type === 'posters').forEach(s => (s.evaluators || []).forEach(pid => o[pid] = evalToken(pid))); return o; },
  evalReset: async (a, sid, poid, pid) => { await db().hdel(K.peval, [sid, poid, pid].join('|')); return true; },
  imgPut: (a, id, d) => imgPut(a, id, d),
  imgGet: (a, l) => imgGet(a, l),
  imgDel: (a, id) => imgDel(a, id),
  regMailSend: (a, items) => regMailSend(a, items),
  regMailLog: (a, e) => regMailLog(a, e),
  regMailHistory: () => regMailHistory(),
  pdfUpload: (a, id, i, n, b64, info) => pdfUpload(a, id, i, n, b64, info),
  pdfInfo: () => pdfMeta(),
  pdfDelete: () => pdfDelete(),
  seedDemo: (a) => svc.seedDemo(a),
  clearProgramme: (a) => svc.clearProgramme(a)
};


/* Migration unique : congrès déplacé du 21-22 au 14-15 octobre 2027 (jours, sessions, propositions, catalogue sponsoring). */
const shiftDates = v => { if (v == null) return v; const t = typeof v === 'string' ? v : JSON.stringify(v);
  const r = t.replace(/2027-10-21/g, '2027-10-14').replace(/2027-10-22/g, '2027-10-15').replace(/21 et 22 octobre 2027/g, '14 et 15 octobre 2027').replace(/21 – 22 octobre 2027/g, '14 – 15 octobre 2027');
  return r === t ? null : r; };
let migDone = false;
async function migrate1410() {
  if (migDone) return; const flag = `${NS}:mig:1410`;
  if (await db().get(flag)) { migDone = true; return; }
  for (const k of [K.congress, K.spons]) { const v = await db().get(k); const r = shiftDates(v); if (r) await db().set(k, r); }
  for (const k of [K.sessions, K.proposals]) { const h = await db().hgetall(k) || {}; const up = {}; for (const [id, v] of Object.entries(h)) { const r = shiftDates(v); if (r) up[id] = r; } if (Object.keys(up).length) await db().hset(k, up); }
  await db().set(flag, new Date().toISOString()); migDone = true;
}
module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  try { await migrate1410(); } catch (e) { console.error('migration 14-15 octobre', e); }
  if (req.method === 'GET') { const q = new URL(req.url || '/', 'http://x').searchParams; if (q.get('public')) { try { const d = await PUBLIC.getPublic(); res.setHeader('Cache-Control', 'public, max-age=20, s-maxage=30, stale-while-revalidate=600'); return res.status(200).json({ ok: true, data: d }); } catch (e) { return res.status(500).json({ ok: false, error: e.message }); } }
    if (q.get('pdf')) { try { return await servePdf(req, res, q); } catch (e) { console.error(e); res.setHeader('Content-Type', 'text/plain; charset=utf-8'); return res.status(500).send('Erreur : ' + e.message); } } }
  if (req.method === 'GET') return res.status(200).json({ ok: true, service: 'API programme ICC 2027', db: !!(process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL), admin: !!process.env.ADMIN_PASSWORD });
  if (req.method !== 'POST') return res.status(405).json({ ok: false, error: 'Méthode non autorisée.' });
  try {
    let b = req.body; if (typeof b === 'string') b = JSON.parse(b || '{}'); if (Buffer.isBuffer(b)) b = JSON.parse(b.toString('utf8') || '{}');
    const args = Array.isArray(b.args) ? b.args : [];
    const ctx = { ip: String(req.headers['x-forwarded-for'] || 'inconnu').split(',')[0].trim(), site: siteOf(req) }; if (ctx.site) CUR_SITE = ctx.site;
    let data;
    if (PUBLIC[b.fn]) data = b.fn === 'getPublic' ? await PUBLIC.getPublic() : await PUBLIC[b.fn](ctx, ...args);
    else if (ADMIN[b.fn]) { const actor = auth(b.token); data = ['registerOnSite', 'resendBadge'].includes(b.fn) ? await ADMIN[b.fn](actor, args[0], ctx) : await ADMIN[b.fn](actor, ...args); }
    else fail('Action inconnue.');
    return res.status(200).json({ ok: true, data });
  } catch (e) {
    // Les règles métier lèvent des Error au message déjà rédigé pour l'utilisateur ; les erreurs de programmation restent génériques.
    const known = e instanceof UserError || !(e instanceof TypeError || e instanceof ReferenceError || e instanceof SyntaxError || e instanceof RangeError);
    if (!known) console.error(e);
    return res.status(200).json({ ok: false, error: known ? e.message : 'Erreur serveur : ' + (e.message || e) });
  }
};

/* Portail ASCo : statistiques du congrès et jeton d'administration (connexion unique). */
module.exports.mintAdminToken = name => makeToken(String(name || 'Administrateur').slice(0, 60));
module.exports.stats = async () => {
  const [regs, spons] = await Promise.all([store.registrations(), db().hgetall(K.sponreq)]);
  const R = Object.values(regs || {}).map(x => typeof x === 'string' ? parse(x) : x).filter(Boolean);
  const S = Object.values(spons || {}).map(x => typeof x === 'string' ? parse(x) : x).filter(Boolean);
  const sum = (a, f) => a.reduce((t, x) => t + (+f(x) || 0), 0);
  const byStatus = {}; S.forEach(s => { byStatus[s.status || 'Reçue'] = (byStatus[s.status || 'Reçue'] || 0) + 1; });
  return { registrations: { total: R.length, paid: R.filter(r => r.paid).length, checkedIn: R.filter(r => r.checkedIn).length, online: R.filter(r => r.source !== 'sur_place').length, amountPaid: sum(R.filter(r => r.paid), r => r.amount) },
    sponsors: { total: S.length, byStatus, amount: sum(S.filter(s => !/annul|refus/i.test(s.status || '')), s => s.total), confirmed: sum(S.filter(s => /confirm|pay/i.test(s.status || '')), s => s.total) } };
};

/* Portail ASCo, trésorerie : encaissements du congrès (sponsors réglés, inscriptions réglées regroupées par jour et par mode). */
module.exports.finList = async () => {
  const [regs, spons] = await Promise.all([store.registrations(), db().hgetall(K.sponreq)]);
  const S = Object.values(spons || {}).map(x => typeof x === 'string' ? parse(x) : x).filter(Boolean).filter(x => +x.paid > 0 && !/annul/i.test(x.status || ''));
  const days = {}; (regs || []).filter(r => r && r.paid && +r.amount > 0).forEach(r => { const d = String(r.paidAt || r.createdAt || '').slice(0, 10) || new Date().toISOString().slice(0, 10), k = d + '|' + (r.payMode || ''); const o = days[k] || (days[k] = { day: d, mode: r.payMode || '', amount: 0, count: 0 }); o.amount += +r.amount; o.count++; });
  return { sponsors: S.map(x => ({ id: x.id, num: x.num, company: x.company, paid: +x.paid, date: x.paidDate || x.date || '', contractNo: x.contractNo || '', payMode: x.payMode || '' })), regDays: Object.values(days) };
};
