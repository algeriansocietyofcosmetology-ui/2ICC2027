/*
 * API — Portail ASCo (même projet que le congrès ICC 2027).
 * Base partagée : chaque collection du portail est un hash Redis (id → JSON) ; settings, pages, traductions sont des clés.
 * Les visiteurs lisent le contenu public (GET ?public=1, mis en cache 30 s) ; les membres lisent en plus leurs propres données ;
 * l'équipe (rôles) lit et écrit selon ses droits. Les écritures arrivent par lots (ascoSync) et sont contrôlées ici, élément par élément.
 * Connexion unique : le compte « admin » + ADMIN_PASSWORD (même mot de passe que l'administration du congrès) est super admin,
 * et l'administration du portail ouvre celles du congrès sans nouvelle saisie.
 */
const crypto = require('crypto');
const { Redis } = require('@upstash/redis');

const NS = (process.env.DB_PREFIX || 'icc27') + ':asco';
let _r; const db = () => _r || (_r = new Redis({ url: process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL, token: process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN }));
class UserError extends Error {}
const fail = m => { throw new UserError(m); };
const parse = s => { if (s == null) return null; if (typeof s === 'object') return s; try { return JSON.parse(s); } catch (e) { return null; } };
const hObj = h => h || {};
const today = () => new Date().toISOString().slice(0, 10);

const COLS = ['users', 'members', 'memberships', 'companies', 'finances', 'articles', 'payments', 'registrations', 'certificates', 'events', 'news', 'documents', 'videos', 'albums', 'publications', 'partners', 'board', 'speakers', 'categories', 'notifications', 'newsletter', 'messages', 'auditLogs'];
const OBJS = ['settings', 'pages', 'translations', 'meta'];
const kc = c => `${NS}:c:${c}`, ko = o => `${NS}:o:${o}`, kb = id => `${NS}:b:${id}`, KEMAIL = `${NS}:email`;

/* Droits de l'équipe : module → collections (miroir de MODULES / ROLES du portail) */
const MODCOLS = { journal: ['articles', 'pages'], finance: ['finances'], bilan: [], companies: ['companies', 'payments'], requests: ['memberships', 'members'], members: ['members', 'memberships'], payments: ['payments', 'memberships'], categories: ['categories'], events: ['events'], registrations: ['registrations'], certificates: ['certificates'], speakers: ['speakers'],
  news: ['news'], documents: ['documents'], publications: ['publications'], videos: ['videos'], albums: ['albums'], partners: ['partners'], board: ['board'], content: ['pages'], notifications: ['notifications'], newsletter: ['newsletter'], messages: ['messages'],
  settings: ['settings', 'meta'], translations: ['translations'], users: ['users'], audit: ['auditLogs'], backup: COLS.concat(OBJS) };
const ROLEMODS = { treasurer: ['dashboard', 'finance'], secretary: ['dashboard', 'bilan'], training: ['dashboard', 'events', 'registrations', 'certificates', 'speakers', 'documents', 'notifications', 'icc'], events: ['dashboard', 'events', 'registrations', 'certificates', 'speakers', 'partners', 'albums', 'videos', 'documents', 'notifications', 'icc'],
  communication: ['dashboard', 'journal', 'news', 'videos', 'albums', 'publications', 'partners', 'content', 'board', 'newsletter', 'messages', 'notifications', 'translations'] };
const STAFF = ['super_admin', 'admin', 'training', 'events', 'communication', 'treasurer', 'secretary'];
const FIN_ROLES = ['super_admin', 'treasurer'];
function staffCan(role, col) {
  if (col === 'finances') return FIN_ROLES.includes(role);
  if (role === 'super_admin') return true;
  if (role === 'admin') return true; // « users » contrôlé à part (comptes membres seulement)
  return (ROLEMODS[role] || []).some(m => (MODCOLS[m] || []).includes(col));
}

/* Jetons signés (8 h) */
const secret = () => process.env.SESSION_SECRET || ('asco:' + (process.env.ADMIN_PASSWORD || ''));
const sign = p => crypto.createHmac('sha256', secret()).update('asco|' + p).digest('base64url');
const makeToken = o => { const p = Buffer.from(JSON.stringify({ ...o, exp: Date.now() + 8 * 3600e3 })).toString('base64url'); return p + '.' + sign(p); };
function session(token) {
  if (!token) return null; const [p, s] = String(token).split('.'); if (!p || !s) return null;
  const a = Buffer.from(sign(p)), b = Buffer.from(s); if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  const o = parse(Buffer.from(p, 'base64url').toString()); if (!o || Date.now() > o.exp) return null; return o;
}
const isStaff = s => !!s && STAFF.includes(s.role);
const ROOT = { id: 'u-root', email: 'admin', role: 'super_admin', active: true };

/* Mots de passe : scrypt côté serveur */
const hashPw = pw => { const salt = crypto.randomBytes(16).toString('hex'); return salt + ':' + crypto.scryptSync(String(pw), salt, 32).toString('hex'); };
const checkPw = (pw, ph) => { if (!ph || !ph.includes(':')) return false; const [salt, h] = ph.split(':'); const x = crypto.scryptSync(String(pw), salt, 32); const y = Buffer.from(h, 'hex'); return x.length === y.length && crypto.timingSafeEqual(x, y); };
const pwOk = p => typeof p === 'string' && p.length >= 8 && /[A-Za-z]/.test(p) && /\d/.test(p);
const cleanUser = u => { if (!u) return u; const o = { ...u }; delete o.ph; delete o.hash; delete o.salt; delete o._pwd; return o; };

async function rateLimit(ip, bucket, max, sec) {
  const k = `${NS}:rl:${bucket}:${ip}`; const n = await db().incr(k); if (n === 1) await db().expire(k, sec); if (n > max) fail('Trop de tentatives. Réessayez dans quelques minutes.');
}

/* Lecture de toute la base */
async function readAll() {
  const p = db().pipeline(); COLS.forEach(c => p.hgetall(kc(c))); OBJS.forEach(o => p.get(ko(o)));
  p.get(`${NS}:visits`);
  const r = await p.exec(); const D = {};
  COLS.forEach((c, i) => { D[c] = Object.values(hObj(r[i])).map(parse).filter(Boolean); });
  OBJS.forEach((o, i) => { D[o] = parse(r[COLS.length + i]) || (o === 'translations' ? { fr: {}, en: {}, ar: {} } : null); });
  if (D.settings) D.settings.visits = +r[COLS.length + OBJS.length] || 0;
  return D;
}
const activeMember = (D, uid) => D.memberships.some(m => m.userId === uid && m.status === 'validee' && (m.end || '') >= today());
function viewFor(D, s) {
  if (isStaff(s)) { const o = { ...D, users: D.users.map(cleanUser) }; if (!FIN_ROLES.includes(s.role)) o.finances = []; return o; }
  const uid = s && s.uid, mine = x => uid && x.userId === uid, act = uid && activeMember(D, uid);
  const regCount = {}; D.registrations.forEach(r => { if (r.status === 'confirmee') regCount[r.eventId] = (regCount[r.eventId] || 0) + 1; });
  const pub = x => x.published !== false;
  const out = {
    settings: D.settings, pages: D.pages, translations: D.translations, meta: D.meta,
    events: D.events.filter(pub).map(e => ({ ...e, _reg: regCount[e.id] || 0 })), news: D.news.filter(pub), articles: D.articles.filter(pub), videos: D.videos, albums: D.albums, publications: D.publications,
    partners: D.partners, board: D.board, speakers: D.speakers, categories: D.categories.filter(c => c.active !== false),
    documents: D.documents.filter(d => d.visibility !== 'admins').map(d => (d.visibility === 'public' || (d.visibility === 'members' && act)) ? d : { ...d, file: d.file ? { name: d.file.name } : undefined }),
    users: [], members: [], memberships: [], companies: [], finances: [], payments: [], registrations: [], certificates: [], notifications: [], newsletter: [], messages: [], auditLogs: []
  };
  const listed = D.members.filter(m => m.privacy && m.privacy.listed && !mine(m));
  out.members = listed.map(m => { const o = { id: m.id, userId: m.userId, title: m.title, firstName: m.firstName, lastName: m.lastName, tags: m.tags, privacy: m.privacy }; (m.privacy.fields || []).forEach(f => { if (f in m) o[f] = m[f]; }); return o; });
  const listedIds = new Set(listed.map(m => m.userId));
  out.memberships = D.memberships.filter(m => listedIds.has(m.userId) && m.status === 'validee').map(m => ({ id: m.id, userId: m.userId, status: m.status, start: m.start, end: m.end, categoryId: m.categoryId }));
  if (uid) {
    const u = D.users.find(x => x.id === uid); if (u) out.users.push(cleanUser(u));
    out.members.push(...D.members.filter(mine)); out.memberships.push(...D.memberships.filter(mine));
    ['payments', 'registrations', 'certificates', 'notifications'].forEach(c => { out[c] = D[c].filter(mine); });
  }
  return out;
}

/* Contrôle d'une écriture */
async function applyOps(s, ops, ctx) {
  if (!Array.isArray(ops) || ops.length > 400) fail('Lot invalide.');
  const D = await readAll(), rejected = [], role = s ? s.role : 'anon', uid = s && s.uid, fresh = [];
  const p = db().pipeline(); let n = 0;
  const get = (c, id) => D[c] && D[c].find(x => x.id === id);
  for (const op of ops) {
    const c = String(op.c || ''), id = op.id != null ? String(op.id).slice(0, 80) : null, del = !!op.del;
    let v = op.v && typeof op.v === 'object' ? op.v : null;
    const no = r => rejected.push({ c, id, reason: r });
    try {
      if (OBJS.includes(c)) {
        if (!v) { no('vide'); continue; }
        if (c === 'settings' && !(isStaff(s) && staffCan(role, 'settings'))) {
          const cur = D.settings || {}; const cnt = { ...(cur.counters || {}) }; Object.entries(v.counters || {}).forEach(([k, x]) => { if (/^[A-Z]{2,6}\d{4}$/.test(k) && Number.isFinite(+x)) cnt[k] = Math.max(+cnt[k] || 0, Math.min(+x, 1e6)); });
          D.settings = { ...cur, counters: cnt }; if (s && s.role === 'secretary' && v.bilanMoral && typeof v.bilanMoral === 'object') D.settings.bilanMoral = v.bilanMoral;
          p.set(ko('settings'), JSON.stringify(D.settings)); n++; continue;
        }
        if (!isStaff(s) || !staffCan(role, c) || (c === 'meta' && role !== 'super_admin')) { no('droits'); continue; }
        if (c === 'settings') { const cur = (D.settings || {}).counters || {}, cnt = { ...(v.counters || {}) }; Object.entries(cur).forEach(([k, x]) => { cnt[k] = Math.max(+cnt[k] || 0, +x || 0); }); v = { ...v, counters: cnt }; delete v.visits; delete v.pageviews; }
        const j = JSON.stringify(v); if (j.length > 900000) { no('trop volumineux'); continue; }
        p.set(ko(c), j); D[c] = v; n++; continue;
      }
      if (!COLS.includes(c) || !id || !/^[\w.-]{1,80}$/.test(id)) { no('collection'); continue; }
      const ex = get(c, id);
      if (v) { v = { ...v, id }; }
      let ok = false;
      if (c === 'auditLogs') { ok = del ? ['super_admin', 'admin'].includes(role) : !ex; if (ok && v) { v.email = s ? (s.email || 'admin') : 'visiteur'; v.userId = uid || null; v.at = v.at || new Date().toISOString(); } }
      else if (c === 'companies') {
        ok = isStaff(s) ? staffCan(role, c) : (!ex && !del && !!v);
        if (ok && !isStaff(s)) { v.status = 'recue'; v.createdAt = new Date().toISOString(); delete v.paidAt; delete v.end; if (!Array.isArray(v.collaborators) || v.collaborators.length > 50) ok = false; }
      }
      else if (c === 'messages' || c === 'newsletter') { ok = isStaff(s) ? staffCan(role, c) : (!ex && !del); if (ok && !isStaff(s) && c === 'newsletter') { const em = String(v.email || '').toLowerCase().trim(); if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(em) || D.newsletter.some(x => x.email === em)) ok = false; else v.email = em; } }
      else if (c === 'users') {
        if (isStaff(s) && role === 'super_admin') ok = true;
        else if (isStaff(s) && role === 'admin') ok = (!ex || ex.role === 'member') && (!v || v.role === 'member');
        else if (!s) ok = !ex && !del && v && v.role === 'member' && !!v._pwd;
        else ok = ex && uid === id && !del; // un membre : sa dernière connexion seulement
        if (ok && v) {
          if (!isStaff(s) && s) v = { ...ex, lastLogin: v.lastLogin || ex.lastLogin };
          v.email = String(v.email || (ex && ex.email) || '').toLowerCase().trim();
          if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v.email)) { no('e-mail invalide'); continue; }
          const other = await db().hget(KEMAIL, v.email); if (other && other !== id) { no('e-mail déjà utilisé'); continue; }
          if (v._pwd) { if (!pwOk(v._pwd)) { no('mot de passe trop faible'); continue; } v.ph = hashPw(v._pwd); } else if (ex && ex.ph) v.ph = ex.ph;
          delete v._pwd; delete v.hash; delete v.salt;
          if (!s) Object.assign(v, { role: 'member', active: true });
          if (ex && ex.email && ex.email !== v.email) p.hdel(KEMAIL, ex.email);
          p.hset(KEMAIL, { [v.email]: id });
        }
        if (ok && del && ex) p.hdel(KEMAIL, ex.email || '');
      }
      else if (c === 'members') { ok = isStaff(s) ? staffCan(role, c) : (s && !del && v && v.userId === uid && (!ex || ex.userId === uid)); }
      else if (c === 'memberships') {
        if (isStaff(s)) ok = staffCan(role, c);
        else if (s) { const st = ['brouillon', 'envoyee']; ok = v ? (v.userId === uid && st.includes(v.status) && (!ex || (ex.userId === uid && st.includes(ex.status)))) : (del && ex && ex.userId === uid && ex.status === 'brouillon'); if (ok && v) { v.paid = false; delete v.number; delete v.validatedAt; } }
      }
      else if (c === 'registrations') {
        if (isStaff(s)) ok = staffCan(role, c);
        else if (s && !del && v && v.userId === uid && (!ex || ex.userId === uid) && ['confirmee', 'attente', 'annulee'].includes(v.status)) { ok = true; v.present = ex ? !!ex.present : false; const ev = get('events', v.eventId); if (!ev || ev.regOpen === false && !ex) ok = false;
          /* paiement : le membre ne peut que déclarer (en cours) ; seul le secrétariat valide */
          if (ok) { const LOCK = ['paye', 'exonere', 'rembourse'], PF = ['payStatus', 'paidAt', 'amount', 'payMethod', 'payRef', 'payProof', 'payDate', 'payDeclaredAt', 'payNote'];
            if (ex && LOCK.includes(ex.payStatus)) PF.forEach(k => { if (k in ex) v[k] = ex[k]; else delete v[k]; });
            else { const full = +ev.price || 0, min = ev.priceMember != null && ev.priceMember !== '' ? +ev.priceMember : full;
              v.amount = ex ? (+ex.amount || 0) : Math.max(min, Math.min(+v.amount || 0, full || min));
              const OPEN = ['non_paye', 'en_cours']; v.payStatus = v.amount > 0 ? (OPEN.includes(v.payStatus) ? v.payStatus : ex && OPEN.includes(ex.payStatus) ? ex.payStatus : 'non_paye') : 'gratuit'; delete v.paidAt; delete v.payNote; } } }
      }
      else if (c === 'notifications') {
        if (isStaff(s)) ok = staffCan(role, c) || !ex; // l'équipe crée des notifications système
        else if (s && !del) { if (ex) { ok = ex.userId === uid; if (ok) v = { ...ex, read: !!(v && v.read) }; } else ok = v && v.userId === uid; }
      }
      else if (c === 'payments' || c === 'certificates') ok = isStaff(s) && staffCan(role, c);
      else ok = isStaff(s) && staffCan(role, c);
      if (!ok) { no('droits'); continue; }
      if (del) { if (ex) { p.hdel(kc(c), id); D[c] = D[c].filter(x => x.id !== id); n++; } continue; }
      const j = JSON.stringify(v); if (j.length > 900000) { no('élément trop volumineux'); continue; }
      if (isStaff(s) && (c === 'news' || c === 'events') && v.published !== false && (!ex || ex.published === false)) fresh.push({ c, v });
      p.hset(kc(c), { [id]: j }); if (ex) Object.assign(ex, v); else D[c].push(v); n++;
    } catch (e) { no(e instanceof UserError ? e.message : 'erreur'); }
  }
  if (n) await p.exec();
  let pushed = null;
  if (fresh.length && !(D.settings && D.settings.pushAuto === false) && fresh.length <= 5) {
    try { for (const f of fresh) pushed = await pushSend(f.c === 'news'
      ? { title: 'Nouvelle actualité ASCo', body: txt(f.v.title), url: '/#/actualite/' + f.v.id, tag: 'news-' + f.v.id }
      : { title: (EV_TYPE[f.v.type] || 'Nouvel événement') + ' — ASCo', body: txt(f.v.title) + (f.v.date ? ' · ' + f.v.date.split('-').reverse().join('/') : ''), url: '/#/evenement/' + f.v.id, tag: 'event-' + f.v.id }); } catch (e) { console.error('push', e.message); }
  }
  return { applied: n, rejected, pushed };
}

/* Notifications push (Web Push) : clés VAPID créées automatiquement au premier usage et gardées dans la base. */
let _wp; const webpush = () => _wp || (_wp = require('web-push'));
const KPUSH = `${NS}:push`;
async function vapid() {
  if (process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY) return { publicKey: process.env.VAPID_PUBLIC_KEY, privateKey: process.env.VAPID_PRIVATE_KEY };
  let v = parse(await db().get(`${NS}:vapid`));
  if (!v || !v.publicKey) { v = webpush().generateVAPIDKeys(); await db().set(`${NS}:vapid`, JSON.stringify(v)); }
  return v;
}
async function pushSend(payload) {
  const v = await vapid(), subs = hObj(await db().hgetall(KPUSH));
  webpush().setVapidDetails('mailto:' + (process.env.PUSH_CONTACT || 'algeriansocietyofcosmetology@gmail.com'), v.publicKey, v.privateKey);
  const body = JSON.stringify(payload), gone = []; let sent = 0;
  await Promise.allSettled(Object.entries(subs).map(async ([id, x]) => {
    const sub = parse(x); if (!sub || !sub.endpoint) { gone.push(id); return; }
    try { await webpush().sendNotification({ endpoint: sub.endpoint, keys: sub.keys }, body, { TTL: 3 * 86400, urgency: 'normal' }); sent++; }
    catch (e) { if (e.statusCode === 404 || e.statusCode === 410) gone.push(id); }
  }));
  if (gone.length) await db().hdel(KPUSH, ...gone);
  return { sent, removed: gone.length, total: Object.keys(subs).length };
}
const EV_TYPE = { congres: 'Congrès', formation: 'Formation', webinar: 'Webinaire', workshop: 'Atelier', conference: 'Conférence', journee: 'Journée scientifique', table_ronde: 'Table ronde' };
const txt = v => !v ? '' : typeof v === 'object' ? (v.fr || v.en || '') : String(v);
const pushStaff = s => isStaff(s) && ['super_admin', 'admin', 'communication', 'events'].includes(s.role);

/* Vérification publique d'une carte, d'un certificat ou d'un badge */
const fmtD = iso => { if (!iso) return '—'; const d = new Date(String(iso).slice(0, 10) + 'T12:00:00'); return isNaN(d) ? iso : d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' }); };
async function verify(code) {
  code = String(code || '').trim().toUpperCase(); if (!code || code.length > 40) return null;
  const D = await readAll(); const name = uid => { const m = D.members.find(x => x.userId === uid); return m ? [m.title, m.firstName, m.lastName].filter(Boolean).join(' ') : '—'; };
  const L = v => v && typeof v === 'object' ? (v.fr || v.en || '') : (v || '');
  const ms = D.memberships.find(m => (m.number || '').toUpperCase() === code), ce = D.certificates.find(x => (x.code || '').toUpperCase() === code), bd = D.registrations.find(r => (r.badge || '').toUpperCase() === code);
  if (ms) { const ok = ms.status === 'validee' && (ms.end || '') >= today(); const cat = D.categories.find(x => x.id === ms.categoryId); return { ok, title: ok ? 'Carte de membre valide' : 'Carte de membre non valide', rows: [['Titulaire', name(ms.userId)], ['Numéro', ms.number], ['Catégorie', cat ? L(cat.name) : '—'], ['Validité', fmtD(ms.end)], ['Statut', ok ? 'Validée' : ((ms.end || '') < today() ? 'Expirée' : ms.status)]] }; }
  if (ce) { const ev = D.events.find(e => e.id === ce.eventId); return { ok: !ce.revoked, title: ce.revoked ? 'Certificat révoqué' : 'Certificat authentique', rows: [['Titulaire', name(ce.userId)], ['Événement', ev ? L(ev.title) : '—'], ['Date', ev ? fmtD(ev.date) : ''], ['Délivré le', fmtD(ce.issuedAt)], ['Code', ce.code]] }; }
  if (bd) { const ev = D.events.find(e => e.id === bd.eventId); return { ok: bd.status === 'confirmee', title: bd.status === 'confirmee' ? 'Badge valide' : 'Badge non valide', rows: [['Participant', name(bd.userId)], ['Événement', ev ? L(ev.title) : ''], ['Code', bd.badge]] }; }
  return { ok: false, title: 'Code inconnu', rows: [['Code saisi', code]] };
}

/* Fichiers volumineux (images, PDF) : découpés en morceaux de 700 Ko */
async function blobPut(s, id, idx, total, part) {
  if (!s) fail('Connexion requise pour déposer un fichier.');
  if (!/^[a-f0-9]{32,64}$/.test(String(id)) || !(total >= 1 && total <= 40) || !(idx >= 0 && idx < total) || typeof part !== 'string' || part.length > 800000) fail('Morceau de fichier invalide.');
  await db().set(`${kb(id)}:${idx}`, part); if (idx === total - 1) await db().set(`${kb(id)}:n`, String(total));
  return true;
}
async function blobGet(id) {
  if (!/^[a-f0-9]{32,64}$/.test(String(id))) return null; const n = +(await db().get(`${kb(id)}:n`)); if (!n) return null;
  const p = db().pipeline(); for (let i = 0; i < n; i++) p.get(`${kb(id)}:${i}`); const parts = await p.exec(); if (parts.some(x => x == null)) return null;
  const s = parts.map(x => typeof x === 'string' ? x : JSON.stringify(x)).join(''); const m = /^data:([^;,]+)?(;base64)?,(.*)$/s.exec(s); if (!m) return null;
  return { type: m[1] || 'application/octet-stream', buf: m[2] ? Buffer.from(m[3], 'base64') : Buffer.from(decodeURIComponent(m[3])) };
}

/* Congrès : tableau de bord et connexion unique */
async function congress(s) {
  if (!isStaff(s) || !['super_admin', 'admin', 'events', 'training'].includes(s.role)) fail('Accès réservé à l\'équipe du congrès.');
  const P = require('./index.js'), R = require('./resumes.js');
  const [ps, rs] = await Promise.all([P.stats().catch(e => ({ error: e.message })), R.stats().catch(e => ({ error: e.message }))]);
  const who = s.email && s.email !== 'admin' ? s.email : 'Administrateur';
  return { stats: { ...ps, abstracts: rs }, sso: ['super_admin', 'admin'].includes(s.role) || s.role === 'events' ? { prog: P.mintAdminToken(who), abs: R.mintAdminToken(), name: who } : null };
}

const PUBLIC = {
  ascoLoad: async (ctx, s) => ({ data: viewFor(await readAll(), s), me: s ? (s.uid === 'u-root' ? ROOT : cleanUser((await readAll()).users.find(u => u.id === s.uid)) || null) : null }),
  ascoLogin: async (ctx, s, email, pwd) => {
    await rateLimit(ctx.ip, 'login', 12, 900); email = String(email || '').trim().toLowerCase();
    const real = process.env.ADMIN_PASSWORD, rootMail = String(process.env.ADMIN_EMAIL || 'admin').toLowerCase();
    if (real && (email === rootMail || email === 'admin') && crypto.timingSafeEqual(crypto.createHash('sha256').update(String(pwd)).digest(), crypto.createHash('sha256').update(real).digest()))
      return { token: makeToken({ uid: 'u-root', role: 'super_admin', email: 'admin' }), user: ROOT };
    const id = await db().hget(KEMAIL, email); const u = id && parse(await db().hget(kc('users'), id));
    if (!u || u.active === false || !checkPw(pwd, u.ph)) fail('Adresse e-mail ou mot de passe incorrect.');
    u.lastLogin = new Date().toISOString(); await db().hset(kc('users'), { [u.id]: JSON.stringify(u) });
    return { token: makeToken({ uid: u.id, role: u.role, email: u.email }), user: cleanUser(u) };
  },
  ascoSync: async (ctx, s, ops) => { if (!s) await rateLimit(ctx.ip, 'anonw', 30, 3600); return applyOps(s, ops, ctx); },
  ascoPwd: async (ctx, s, oldPw, newPw) => {
    if (!s || s.uid === 'u-root') fail('Changement impossible pour ce compte (mot de passe défini dans Vercel : ADMIN_PASSWORD).');
    const u = parse(await db().hget(kc('users'), s.uid)); if (!u || !checkPw(oldPw, u.ph)) fail('Mot de passe actuel incorrect.');
    if (!pwOk(newPw)) fail('8 caractères minimum, avec au moins une lettre et un chiffre.');
    u.ph = hashPw(newPw); u.mustChange = false; await db().hset(kc('users'), { [u.id]: JSON.stringify(u) }); return true;
  },
  ascoVerify: async (ctx, s, code) => { await rateLimit(ctx.ip, 'verify', 60, 600); return verify(code); },
  ascoBlobPut: async (ctx, s, id, idx, total, part) => blobPut(s, id, idx, total, part),
  ascoCongress: async (ctx, s) => congress(s),
  ascoHit: async (ctx, s, c, id) => {
    await rateLimit(ctx.ip, 'hit', 120, 3600); const f = { videos: 'views', documents: 'downloads' }[c]; if (!f || !/^[\w.-]{1,80}$/.test(String(id))) return false;
    const x = parse(await db().hget(kc(c), String(id))); if (!x) return false; x[f] = (+x[f] || 0) + 1; await db().hset(kc(c), { [x.id]: JSON.stringify(x) }); return true;
  },
  ascoPushKey: async () => ({ key: (await vapid()).publicKey }),
  ascoPushSub: async (ctx, s, sub) => {
    await rateLimit(ctx.ip, 'psub', 20, 3600);
    if (!sub || typeof sub.endpoint !== 'string' || !/^https:\/\//.test(sub.endpoint) || sub.endpoint.length > 800 || !sub.keys || !sub.keys.p256dh || !sub.keys.auth) fail('Abonnement invalide.');
    const id = crypto.createHash('sha256').update(sub.endpoint).digest('hex').slice(0, 40);
    await db().hset(KPUSH, { [id]: JSON.stringify({ endpoint: sub.endpoint, keys: { p256dh: String(sub.keys.p256dh).slice(0, 200), auth: String(sub.keys.auth).slice(0, 100) }, at: new Date().toISOString(), uid: s ? s.uid : null }) });
    return true;
  },
  ascoPushUnsub: async (ctx, s, endpoint) => { const id = crypto.createHash('sha256').update(String(endpoint || '')).digest('hex').slice(0, 40); await db().hdel(KPUSH, id); return true; },
  /* Traduction automatique FR -> EN/AR pour l’équipe : DeepL (DEEPL_API_KEY) ou Google (GOOGLE_TRANSLATE_KEY) si configurés, sinon MyMemory (gratuit ; TRANSLATE_EMAIL augmente le quota). Résultats mis en cache. */
  ascoTranslate: async (ctx, s, text, lang) => { if (!isStaff(s)) fail('Accès réservé.'); text = String(text || '').slice(0, 5000); lang = lang === 'ar' ? 'ar' : 'en'; if (!text.trim()) return { text: '' };
    await rateLimit(ctx.ip, 'tr', 400, 3600); const KT = `${NS}:tr`, h = crypto.createHash('sha1').update(lang + '|' + text).digest('hex'), hit = await db().hget(KT, h); if (hit) return { text: String(hit), cached: true };
    let out = '', via = '';
    try {
      if (process.env.DEEPL_API_KEY) { const k = process.env.DEEPL_API_KEY, url = (k.endsWith(':fx') ? 'https://api-free.deepl.com' : 'https://api.deepl.com') + '/v2/translate';
        const r = await fetch(url, { method: 'POST', headers: { Authorization: 'DeepL-Auth-Key ' + k, 'Content-Type': 'application/json' }, body: JSON.stringify({ text: [text], source_lang: 'FR', target_lang: lang === 'en' ? 'EN-GB' : 'AR' }) });
        if (r.ok) { out = (((await r.json()).translations || [])[0] || {}).text || ''; via = 'deepl'; } }
      if (!out && process.env.GOOGLE_TRANSLATE_KEY) { const r = await fetch('https://translation.googleapis.com/language/translate/v2?key=' + encodeURIComponent(process.env.GOOGLE_TRANSLATE_KEY), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ q: text, source: 'fr', target: lang, format: 'text' }) });
        if (r.ok) { const j = await r.json(); out = (((j.data || {}).translations || [])[0] || {}).translatedText || ''; via = 'google'; } }
    } catch (e) { out = ''; }
    if (!out) { const parts = [];
      for (const p of text.split(/(\n+)/)) { if (!p.trim()) { parts.push(p); continue; } const chunks = []; let cur = '';
        for (const sent of p.match(/[^.!?;:]+[.!?;:]*\s*/g) || [p]) { if ((cur + sent).length > 450 && cur) { chunks.push(cur); cur = ''; } cur += sent; } if (cur) chunks.push(cur);
        const tr = [];
        for (const c of chunks) { const u = 'https://api.mymemory.translated.net/get?q=' + encodeURIComponent(c.trim()) + '&langpair=fr|' + lang + (process.env.TRANSLATE_EMAIL ? '&de=' + encodeURIComponent(process.env.TRANSLATE_EMAIL) : '');
          let j = null; try { const r = await fetch(u); j = r.ok ? await r.json() : null; } catch (e) { j = null; }
          if (!j || String(j.responseStatus) !== '200') fail('service de traduction indisponible (quota atteint ?). Réessayez plus tard ou ajoutez DEEPL_API_KEY dans Vercel.');
          tr.push(j.responseData.translatedText); }
        parts.push(tr.join(' ')); }
      out = parts.join(''); via = 'mymemory'; }
    if (out) await db().hset(KT, { [h]: out }); return { text: out, via }; },
  ascoPushStats: async (ctx, s) => { if (!pushStaff(s)) fail('Accès réservé.'); const h = hObj(await db().hgetall(KPUSH)); return { total: Object.keys(h).length }; },
  ascoPushSend: async (ctx, s, title, body, url) => {
    if (!pushStaff(s)) fail('Accès réservé.'); title = String(title || '').trim().slice(0, 80); body = String(body || '').trim().slice(0, 240); url = String(url || '/').trim().slice(0, 300);
    if (!title) fail('Indiquez un titre.'); if (!/^\/|^#/.test(url)) url = '/'; if (url.startsWith('#')) url = '/' + url;
    return pushSend({ title, body, url, tag: 'manual-' + Date.now() });
  },
  ascoFinCongress: async (ctx, s) => { if (!s || !FIN_ROLES.includes(s.role)) fail('Accès réservé au trésorier.'); return require('./index.js').finList(); },
  ascoVisit: async (ctx) => { await rateLimit(ctx.ip, 'visit', 20, 3600); await db().incr(`${NS}:visits`); return true; }
};

module.exports = async (req, res) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  try {
    if (req.method === 'GET') {
      const q = req.query || {};
      if (q.blob) { const b = await blobGet(q.blob); if (!b) { res.status(404).end('Fichier introuvable'); return; } res.setHeader('Content-Type', b.type); res.setHeader('Cache-Control', 'public, max-age=31536000, immutable'); res.status(200).send(b.buf); return; }
      if (q.public) { const D = await readAll(); res.setHeader('Cache-Control', 'no-cache'); res.setHeader('Vercel-CDN-Cache-Control', 'max-age=15, stale-while-revalidate=60'); res.status(200).json({ ok: true, data: { data: viewFor(D, null), me: null } }); return; }
      let dbok = false; try { await db().ping(); dbok = true; } catch (e) {}
      res.status(200).json({ ok: true, service: 'API portail ASCo', db: dbok, admin: !!process.env.ADMIN_PASSWORD }); return;
    }
    const body = typeof req.body === 'string' ? parse(req.body) || {} : (req.body || {});
    const fn = PUBLIC[body.fn]; if (!fn) fail('Action inconnue.');
    const ctx = { ip: String(req.headers['x-forwarded-for'] || 'inconnu').split(',')[0].trim() };
    const data = await fn(ctx, session(body.token), ...(Array.isArray(body.args) ? body.args : []));
    res.setHeader('Cache-Control', 'no-store'); res.status(200).json({ ok: true, data });
  } catch (e) {
    const known = e instanceof UserError || /Trop de tentatives/.test(e.message);
    if (!known) console.error(e);
    res.status(200).json({ ok: false, error: known ? e.message : 'Erreur serveur.' });
  }
};
