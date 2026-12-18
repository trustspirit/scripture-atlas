// A small DOM for rendering the card views in node (no layout): elements and text nodes, attributes and dataset,
// classList, the simple selectors the views and tests use (tag, .class, [attr], [attr="v"], descendant, `>`,
// `:scope >`), open on <details>, focus. Enough for js/ui/dom.js el() and js/ui/detail.js renderDetail.

class FakeText {
  constructor(t) { this.nodeType = 3; this.tagName = '#text'; this._text = String(t); this.parentElement = null; this.children = []; }
  get textContent() { return this._text; }
  set textContent(v) { this._text = String(v); }
  all() { return []; }
  remove() { if (this.parentElement) this.parentElement._drop(this); }
}

class FakeEl {
  constructor(tag) {
    this.nodeType = 1;
    this.tagName = tag.toUpperCase();
    this.childNodes = [];
    this.parentElement = null;
    this.attrs = {};
    this.style = { setProperty() {}, removeProperty() {} };
    this.open = false;
    this.scrollTop = 0; this.scrollLeft = 0; this.clientWidth = 0; this.clientHeight = 0; this.scrollWidth = 0; this.scrollHeight = 0;
    this.offsetWidth = 0; this.offsetHeight = 0; this.offsetLeft = 0;
    const self = this;
    this.classList = {
      add: (...c) => { const s = new Set(self._classes()); c.forEach(x => s.add(x)); self.className = [...s].join(' '); },
      remove: (...c) => { self.className = self._classes().filter(x => !c.includes(x)).join(' '); },
      contains: (c) => self._classes().includes(c),
      toggle: (c, on) => { const has = self._classes().includes(c); const want = on === undefined ? !has : !!on; if (want !== has) (want ? self.classList.add(c) : self.classList.remove(c)); return want; },
    };
  }
  _classes() { return String(this.attrs.class || '').split(/\s+/).filter(Boolean); }
  get className() { return this.attrs.class || ''; }
  set className(v) { this.attrs.class = String(v); }
  get children() { return this.childNodes.filter(n => n.nodeType === 1); }
  get dataset() {
    const out = {};
    for (const [k, v] of Object.entries(this.attrs)) if (k.startsWith('data-')) out[k.slice(5).replace(/-(\w)/g, (_, c) => c.toUpperCase())] = v;
    const el = this;
    return new Proxy(out, { set(o, k, v) { el.attrs[`data-${String(k).replace(/[A-Z]/g, c => `-${c.toLowerCase()}`)}`] = String(v); o[k] = v; return true; } });
  }
  get hidden() { return 'hidden' in this.attrs; }
  set hidden(v) { if (v) this.attrs.hidden = ''; else delete this.attrs.hidden; }
  setAttribute(k, v) { this.attrs[k] = String(v); }
  getAttribute(k) { return k in this.attrs ? this.attrs[k] : null; }
  hasAttribute(k) { return k in this.attrs; }
  removeAttribute(k) { delete this.attrs[k]; }
  // listeners are kept so a test can fire one (`dispatch('error')`); nothing else dispatches events
  addEventListener(type, fn) { (this._on ||= {})[type] = [...((this._on || {})[type] || []), fn]; }
  removeEventListener() {}
  dispatch(type) { for (const fn of (this._on && this._on[type]) || []) fn({ type, target: this }); }
  getBoundingClientRect() { return { top: 0, left: 0, right: 0, bottom: 0, width: 0, height: 0 }; }
  scrollTo() {}
  scrollBy() {}
  focus() { globalThis.document.activeElement = this; }
  get isConnected() { let n = this; while (n.parentElement) n = n.parentElement; return n === globalThis.document.body; }
  _adopt(c) {
    if (c === null || c === undefined || c === false) return null;
    const n = typeof c === 'string' || typeof c === 'number' ? new FakeText(c) : c;
    if (n.parentElement) n.parentElement._drop(n);
    n.parentElement = this;
    return n;
  }
  _drop(n) { this.childNodes = this.childNodes.filter(x => x !== n); n.parentElement = null; }
  append(...kids) { for (const c of kids) { const n = this._adopt(c); if (n) this.childNodes.push(n); } }
  prepend(...kids) { const ns = kids.map(c => this._adopt(c)).filter(Boolean); this.childNodes.unshift(...ns); }
  replaceChildren(...kids) { for (const c of this.childNodes) c.parentElement = null; this.childNodes = []; this.append(...kids); }
  after(...kids) { const p = this.parentElement; if (!p) return; const i = p.childNodes.indexOf(this); const ns = kids.map(c => p._adopt(c)).filter(Boolean); p.childNodes.splice(p.childNodes.indexOf(this) + 1 || i + 1, 0, ...ns); }
  before(...kids) { const p = this.parentElement; if (!p) return; const ns = kids.map(c => p._adopt(c)).filter(Boolean); p.childNodes.splice(p.childNodes.indexOf(this), 0, ...ns); }
  remove() { if (this.parentElement) this.parentElement._drop(this); }
  contains(n) { for (let x = n; x; x = x.parentElement) if (x === this) return true; return false; }
  set textContent(v) { this.replaceChildren(); if (v !== '' && v !== null && v !== undefined) this.append(String(v)); }
  get textContent() { return this.childNodes.map(c => c.textContent).join(''); }
  /** Every descendant element matching `pred`, in document order. */
  all(pred, out = []) { for (const c of this.children) { if (pred(c)) out.push(c); c.all(pred, out); } return out; }
  byClass(cls) { return this.all(n => n._classes().includes(cls)); }
  matches(sel) { return matchesCompound(this, sel); }
  closest(sel) { for (let n = this; n && n.nodeType === 1; n = n.parentElement) if (matchesCompound(n, sel)) return n; return null; }
  querySelectorAll(sel) { return select(this, sel); }
  querySelector(sel) { return select(this, sel)[0] || null; }
}

// ---------- selectors: compounds joined by descendant (space) or child (>) combinators ----------
function parseCompound(s) {
  const out = { tag: null, classes: [], attrs: [] };
  const re = /([a-zA-Z][\w-]*)|\.([\w-]+)|\[([\w-]+)(?:="([^"]*)")?\]/g;
  let m;
  while ((m = re.exec(s))) {
    if (m[1]) out.tag = m[1].toUpperCase();
    else if (m[2]) out.classes.push(m[2]);
    else out.attrs.push([m[3], m[4]]);
  }
  return out;
}
function matchesCompound(n, s) {
  if (!n || n.nodeType !== 1) return false;
  const c = typeof s === 'string' ? parseCompound(s) : s;
  if (c.tag && n.tagName !== c.tag) return false;
  const cls = n._classes();
  if (!c.classes.every(x => cls.includes(x))) return false;
  return c.attrs.every(([k, v]) => (k === 'open' && n.tagName === 'DETAILS' ? n.open : k in n.attrs && (v === undefined || n.attrs[k] === v)));
}
function select(root, sel) {
  const tokens = sel.replace(/:scope/g, ' :scope ').match(/(?:[^\s>"]|"[^"]*")+|>/g) || [];
  const steps = []; // [{comb, compound}]
  let comb = ' ';
  for (const t of tokens) {
    if (t === '>') { comb = '>'; continue; }
    if (t === ':scope') { steps.push({ comb, scope: true }); comb = ' '; continue; }
    steps.push({ comb, compound: parseCompound(t) });
    comb = ' ';
  }
  let set = [root];
  let first = true;
  for (const st of steps) {
    if (st.scope) { set = [root]; first = false; continue; }
    const next = [];
    for (const base of set) {
      const pool = st.comb === '>' ? base.children : base.all(() => true);
      for (const n of pool) if (matchesCompound(n, st.compound) && !next.includes(n)) next.push(n);
    }
    set = next;
    first = false;
  }
  void first;
  return set.filter(n => n !== root);
}

/** Installs the fake document (and the little of window the views read) on globalThis; returns the document. */
export function installFakeDom({ width = 1440 } = {}) {
  const body = new FakeEl('body');
  const doc = {
    body, activeElement: body,
    createElement: (t) => new FakeEl(t),
    createElementNS: (_ns, t) => new FakeEl(t),
    createTextNode: (t) => new FakeText(t),
    addEventListener() {}, removeEventListener() {},
    querySelector: (s) => body.querySelector(s),
    querySelectorAll: (s) => body.querySelectorAll(s),
    getElementById: () => null,
  };
  globalThis.document = doc;
  const mq = () => ({ matches: false, addEventListener() {}, removeEventListener() {} });
  globalThis.window = { matchMedia: mq, devicePixelRatio: 1, innerWidth: width, innerHeight: 900, addEventListener() {}, removeEventListener() {} };
  globalThis.matchMedia = mq;
  globalThis.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };
  globalThis.requestAnimationFrame = () => 0;
  globalThis.cancelAnimationFrame = () => {};
  globalThis.fetch = () => Promise.reject(new Error('offline (test)'));
  if (!globalThis.CSS) globalThis.CSS = { escape: (s) => String(s) };
  return doc;
}
