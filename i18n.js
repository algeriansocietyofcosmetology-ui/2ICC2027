/*
 * Site bilingue FR / EN — ICC 2027.
 * Les pages sont écrites en français ; en anglais, chaque texte affiché est remplacé à la volée
 * à partir du dictionnaire ci-dessous (i18n-en.js). L'administration reste en français.
 * Langue : ?lang=en ou ?lang=fr dans l'adresse, sinon le dernier choix, sinon la langue du navigateur.
 */
(function () {
  var KEY = 'icc-lang';
  var q = null; try { q = new URLSearchParams(location.search).get('lang'); } catch (e) {}
  var saved = null; try { saved = localStorage.getItem(KEY); } catch (e) {}
  var nav = String(navigator.language || 'fr').toLowerCase();
  var L = (q || saved || (/^(fr|ar)/.test(nav) ? 'fr' : 'en')).slice(0, 2).toLowerCase();
  if (L !== 'en') L = 'fr';
  if (q) { try { localStorage.setItem(KEY, L); } catch (e) {} }
  window.LANG = L;
  document.documentElement.lang = L;
  var I = window.I18N = window.I18N || { dict: {}, rx: [] };
  I.lang = L;
  I.skip = I.skip || function () { return false; };
  I.set = function (l) { try { localStorage.setItem(KEY, l); } catch (e) {} var u = new URL(location.href); u.searchParams.delete('lang'); location.replace(u.toString()); };
  I.t = function (s) { return L === 'en' ? (tr(s) || s) : s; };
  if (L !== 'en') { ready(addSwitch); return; }

  /* Dates et heures en anglais */
  var D = Date.prototype, f1 = D.toLocaleDateString, f2 = D.toLocaleTimeString, f3 = D.toLocaleString;
  var loc = function (l) { return (!l || /^fr/i.test(String(l))) ? 'en-GB' : l; };
  D.toLocaleDateString = function (l, o) { return I.skip() ? f1.call(this, l, o) : f1.call(this, loc(l), o); };
  D.toLocaleTimeString = function (l, o) { return I.skip() ? f2.call(this, l, o) : f2.call(this, loc(l), o); };
  D.toLocaleString = function (l, o) { return I.skip() ? f3.call(this, l, o) : f3.call(this, loc(l), o); };

  var norm = function (s) { return String(s).replace(/[\u00a0\u202f]/g, ' ').replace(/\s+/g, ' ').trim(); };
  function tr(s) {
    var k = norm(s); if (!k || !/[A-Za-zÀ-ÿ]/.test(k)) return null;
    var d = I.dict[k]; if (d != null) return d;
    for (var i = 0; i < I.rx.length; i++) { var r = I.rx[i]; if (r[0].test(k)) { r[0].lastIndex = 0; return k.replace(r[0], r[1]); } }
    return null;
  }
  I.tr = tr;
  var ATTR = ['placeholder', 'title', 'aria-label', 'alt'];
  function doText(n) {
    var v = n.nodeValue, out = tr(v); if (out == null || out === norm(v)) return;
    var p = n.parentNode;
    if (p && p.tagName === 'OPTION' && !p.hasAttribute('value')) p.setAttribute('value', p.textContent);
    if (p && (p.tagName === 'SCRIPT' || p.tagName === 'STYLE' || p.tagName === 'TEXTAREA')) return;
    var lead = v.match(/^\s*/)[0], trail = v.match(/\s*$/)[0];
    n.nodeValue = lead + out + trail;
  }
  function doEl(el) {
    for (var i = 0; i < ATTR.length; i++) { var a = el.getAttribute && el.getAttribute(ATTR[i]); if (a) { var t = tr(a); if (t != null) el.setAttribute(ATTR[i], t); } }
    if (el.tagName === 'INPUT' && /^(button|submit)$/i.test(el.type) && el.value) { var t2 = tr(el.value); if (t2 != null) el.value = t2; }
  }
  function walk(root) {
    if (I.skip()) return;
    if (root.nodeType === 3) { doText(root); return; }
    if (root.nodeType !== 1 || root.closest && root.closest('[data-noi18n]')) return;
    doEl(root);
    var w = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, null), n;
    while ((n = w.nextNode())) { if (n.nodeType === 3) doText(n); else if (!n.hasAttribute('data-noi18n')) doEl(n); }
  }
  I.walk = walk;
  var busy = false, wasSkip = false;
  var mo = new MutationObserver(function (ms) {
    if (busy) return; if (I.skip()) { wasSkip = true; return; }
    if (wasSkip) { wasSkip = false; busy = true; try { walk(document.body); } finally { busy = false; } return; }
    busy = true;
    try { ms.forEach(function (m) {
      if (m.type === 'characterData') doText(m.target);
      else if (m.type === 'attributes') doEl(m.target);
      else m.addedNodes.forEach(walk);
    }); } finally { busy = false; }
  });
  function start() {
    walk(document.body);
    var t = tr(document.title); if (t) document.title = t;
    mo.observe(document.body, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ATTR });
    addSwitch();
  }
  function ready(f) { if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', f); else f(); }
  ready(start);

  function addSwitch() {
    var nav = document.querySelector('nav.modes, nav.tabs'); if (!nav || document.getElementById('langsw')) return;
    var b = document.createElement('button'); b.id = 'langsw'; b.type = 'button'; b.setAttribute('data-noi18n', '');
    b.innerHTML = L === 'en' ? '<b>EN</b> · FR' : '<b>FR</b> · EN';
    b.title = L === 'en' ? 'Version française' : 'English version';
    b.setAttribute('aria-label', b.title);
    b.style.cssText = 'border:1px solid currentColor;border-radius:99px;background:none;color:inherit;opacity:.85;padding:3px 10px;margin:auto 0 auto 8px;font:500 12px/1.4 inherit;cursor:pointer;white-space:nowrap;align-self:center';
    b.onclick = function () { I.set(L === 'en' ? 'fr' : 'en'); };
    nav.appendChild(b);
  }
})();
