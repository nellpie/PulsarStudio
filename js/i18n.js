// PulsarStudio dil sistemi (EN / TR)
// Arayüz Türkçe yazılır; İngilizce seçiliyken ekrandaki metinler js/i18n-en.js sözlüğüyle çevrilir.
// Türkçeye dönünce orijinal metinler geri konur. Seçim tarayıcıda hatırlanır. Varsayılan: İngilizce.
(function () {
  'use strict';
  const KEY = 'pulsarstudio.lang';
  const DICT = new Map(Object.entries(window.PS_I18N_EN || {}));
  const PH = '\u0001';
  const ATTRS = ['title', 'placeholder', 'aria-label', 'alt'];
  // Kullanıcının kendi yazdığı içerik çevrilmez
  const SKIP_SEL = 'script,style,textarea,.bar,#kgShName,[data-noi18n]';
  const SKIP_ATTR = '[data-noi18n]';

  let lang = 'en';
  try { lang = localStorage.getItem(KEY) || 'en'; } catch (e) { }
  if (lang !== 'en' && lang !== 'tr') lang = 'en';

  // değişken içeren metinler için kalıplar: "{} öğe seçili" -> /^(.*?) öğe seçili$/
  const esc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const PATS = [];
  for (const [k, v] of DICT) {
    if (k.includes(PH)) PATS.push({ re: new RegExp('^' + k.split(PH).map(esc).join('([\\s\\S]*?)') + '$'), v, n: k.replace(/\u0001/g, '').length });
    else if (/[:：]$/.test(k)) PATS.push({ re: new RegExp('^' + esc(k) + '(\\s[\\s\\S]*)$'), v: v + '{}', n: k.length });
  }
  PATS.sort((a, b) => b.n - a.n);

  // exact sentence or pattern only (no splitting): used when looking for sentence groups
  function trExact(s) {
    const core = s.trim(); let out = DICT.get(core);
    if (out == null) for (const p of PATS) { const m = core.match(p.re); if (!m) continue; let i = 1; out = p.v.replace(/\{\}/g, () => { const g = m[i++] ?? ''; const t = g.trim() ? trExact(g) : null; return t ?? g; }); break; }
    return out;
  }
  function tr(s) {
    if (!s || !/[A-Za-zÀ-ž]/.test(s)) return null;
    const lead = s.match(/^\s*/)[0], trail = s.match(/\s*$/)[0], core = s.trim();
    if (!core) return null;
    let out = DICT.get(core);
    if (out == null) {
      for (const p of PATS) {
        const m = core.match(p.re); if (!m) continue;
        let i = 1; out = p.v.replace(/\{\}/g, () => { const g = m[i++] ?? ''; const t = g.trim() ? tr(g) : null; return t ?? g; });
        break;
      }
    }
    if (out == null && /[.!?…]\s+\S/.test(core)) {   // art arda eklenmiş cümleler
      const parts = core.split(/(?<=[.!?…])\s+/);
      if (parts.length > 1) {   // en uzun çevrilebilen cümle gruplarını sırayla bul
        const res = []; let any = false;
        for (let i = 0; i < parts.length;) {
          let j = parts.length, t = null;
          for (; j > i; j--) { t = (j - i === parts.length) ? null : trExact(parts.slice(i, j).join(' ')); if (t != null) break; }
          if (t != null) { res.push(t.trim()); any = true; i = j; } else { res.push(parts[i]); i++; }
        }
        if (any) out = res.join(' ');
      }
    }
    if (out == null && core.includes(', ')) {   // "Efekt, Ekran yazısı" gibi listeler
      const parts = core.split(', '), tp = parts.map(x => DICT.get(x));
      if (tp.some(x => x != null)) out = parts.map((x, i) => tp[i] ?? x).join(', ');
    }
    return out == null ? null : lead + out + trail;
  }

  const origText = new WeakMap(), setText = new WeakMap();
  const origAttr = new WeakMap(), setAttr = new WeakMap();
  const skip = el => !el || (el.closest && el.closest(SKIP_SEL));

  function doText(n) {
    if (lang !== 'en') return;
    const v = n.nodeValue;
    if (setText.get(n) === v) return;
    if (skip(n.parentElement)) return;
    const t = tr(v);
    if (t != null && t !== v) { origText.set(n, v); setText.set(n, t); n.nodeValue = t; }
  }
  function doAttrs(el) {
    if (lang !== 'en' || (el.closest && el.closest(SKIP_ATTR))) return;
    for (const a of ATTRS) {
      const v = el.getAttribute(a); if (v == null) continue;
      const S = setAttr.get(el); if (S && S[a] === v) continue;
      const t = tr(v);
      if (t != null && t !== v) {
        let O = origAttr.get(el); if (!O) origAttr.set(el, O = {});
        let S2 = setAttr.get(el); if (!S2) setAttr.set(el, S2 = {});
        O[a] = v; S2[a] = t; el.setAttribute(a, t);
      }
    }
  }
  function walk(root) {
    if (root.nodeType === 3) { doText(root); return; }
    if (root.nodeType !== 1 && root.nodeType !== 9 && root.nodeType !== 11) return;
    if (root.nodeType === 1) doAttrs(root);
    const tw = document.createTreeWalker(root, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
    let n; while ((n = tw.nextNode())) { if (n.nodeType === 3) doText(n); else doAttrs(n); }
  }
  function restore(root) {
    const tw = document.createTreeWalker(root, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
    let n; while ((n = tw.nextNode())) {
      if (n.nodeType === 3) { const o = origText.get(n); if (o != null && setText.get(n) === n.nodeValue) n.nodeValue = o; setText.delete(n); }
      else { const O = origAttr.get(n), S = setAttr.get(n); if (O) for (const a in O) if (S && n.getAttribute(a) === S[a]) n.setAttribute(a, O[a]); setAttr.delete(n); }
    }
  }

  const mo = new MutationObserver(list => {
    if (lang !== 'en') return;
    for (const m of list) {
      if (m.type === 'characterData') doText(m.target);
      else if (m.type === 'attributes') doAttrs(m.target);
      else for (const n of m.addedNodes) walk(n);
    }
  });

  function setLang(l) {
    if (l !== 'en' && l !== 'tr') return;
    lang = l;
    try { localStorage.setItem(KEY, l); } catch (e) { }
    document.documentElement.lang = l;
    if (l === 'en') walk(document.documentElement); else restore(document.documentElement);
    const b = document.getElementById('bLang'); if (b) { b.querySelector('b').textContent = l.toUpperCase(); b.title = l === 'en' ? 'Language: English (click for Türkçe)' : 'Dil: Türkçe (İngilizce için tıkla)'; b.setAttribute('aria-label', b.title); }
    window.dispatchEvent(new CustomEvent('pulsar:lang', { detail: l }));
  }

  window.I18N = { get lang() { return lang; }, set: setLang, tr };
  // Koddan çağrılır: yeni öğelerin varsayılan adları/metinleri seçili dilde gelsin
  window.i18nT = s => (lang === 'en' ? (tr(s) ?? s) : s);

  mo.observe(document.documentElement, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ATTRS });
  const b = document.getElementById('bLang');
  if (b) b.addEventListener('click', () => setLang(lang === 'en' ? 'tr' : 'en'));
  setLang(lang);
})();
