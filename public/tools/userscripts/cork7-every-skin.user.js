// ==UserScript==
// @name         Cork7 - Every Skin (all screens, local visual)
// @namespace    cork7/local-features
// @version      1.5.2
// @description  Every item owned in the Locker and worn in every screen/gamemode. Visual only: no purchase, no server write, no score change.
// @match        https://cork7.com/*
// @match        https://www.cork7.com/*
// @grant        none
// @run-at       document-idle
// ==/UserScript==
/*
 * HOW IT WORKS
 * ------------
 * The game's ownership gate (rider-appearance, export $) is:
 *
 *   owned(item, bestScore, grantedItems) =
 *     ('score' in item.unlock && bestScore >= item.unlock.score) ||
 *     grantedItems.includes(item.value)
 *
 * The Locker builds every item tile with that same predicate, so we don't need
 * to fake an account or touch the shop: we give each catalog item a `score: 0`
 * unlock in memory. Every tile then reads as OWNED and becomes equippable.
 * Nothing is persisted to the server; localStorage only remembers the toggle.
 *
 * The Locker's engine sanitizer uses the identical gate, so outfits made of
 * normally-locked items survive instead of being reset to defaults.
 *
 * v1.1: chunk URLs are discovered from the game-client bundle source, not just
 * loaded resources. The locker/items chunks load lazily, so at document_idle
 * they are usually absent from performance entries â€” that left skis and some
 * accessories unpatched. A DOM fallback also clears any locked tile React
 * still renders.
 */
(() => {
  'use strict';

  const LS_KEY = 'cork7.everySkin.enabled';
  const originalUnlock = new WeakMap();
  let enabled = true;
  try { enabled = localStorage.getItem(LS_KEY) !== '0'; } catch (_) {}

  let catalog = [];
  let observer = null;
  let loadAttempts = 0;
  let enginePatched = false;
  let patchedEngine = null;
  let engineRef = null;
  let outfitHook = null;
  let desiredOutfit = null;
  let slotMapper = null;
  let shopCleared = 0;
  let bestBySlot = {};
  let originalOutfit = null;
  const LOCAL_ACCOUNT = '__local_visual__';
  const OUTFIT_KEYS = [
    'skiItem', 'boardItem', 'jacketItem', 'pantsItem', 'helmetItem',
    'headItem', 'goggleItem', 'gloveItem', 'bootItem', 'bindingItem',
    'polesItem', 'neckItem', 'earItem', 'ride'
  ];

  /* ---------------------------------------------------------------- helpers */

  async function gameClientSource() {
    const names = performance.getEntriesByType('resource').map(e => e.name);
    let gc = names.find(n => /\/game-client-[A-Za-z0-9_-]+\.js(?:$|\?)/.test(n));
    if (!gc) {
      try {
        const html = await (await fetch(location.href)).text();
        const m = html.match(/_next\/static\/chunks\/game-client-[A-Za-z0-9_-]+\.js/);
        if (m) gc = new URL('/' + m[0], location.origin).href;
      } catch (_) {}
    }
    if (!gc) return '';
    try { return await (await fetch(gc)).text(); } catch (_) { return ''; }
  }

  // The bundle is always loaded at document_idle; chunk names rotate on every
  // deploy, so read current names from it instead of guessing hashes.
  async function chunkUrls(pattern, fallbackNames) {
    const out = [];
    const push = u => { if (u && !out.includes(u)) out.push(u); };

    for (const n of performance.getEntriesByType('resource').map(e => e.name)) {
      if (pattern.test(n)) push(n);
    }

    const src = await gameClientSource();
    if (src) {
      const re = /_next\/static\/chunks\/((?:rider-appearance|items|season|item-assets|board-grabs|shop)-[A-Za-z0-9_-]+\.js)/g;
      for (const m of src.matchAll(re)) {
        if (pattern.test(m[1])) push(new URL('/' + m[0], location.origin).href);
      }
    }

    for (const name of fallbackNames) {
      push(new URL('/_next/static/chunks/' + name, location.origin).href);
    }
    return out;
  }

  async function loadCatalog() {
    // Every item-bearing chunk, not just the two original ones. Season passes,
    // item assets, board grabs and the shop all contribute items; pulling them
    // in is what makes the full in-game catalog available.
    const patterns = [
      /rider-appearance-[A-Za-z0-9_-]+\.js(?:$|\?)/,
      /(?:^|\/)items-[A-Za-z0-9_-]+\.js(?:$|\?)/,
      /season-[A-Za-z0-9_-]+\.js(?:$|\?)/,
      /item-assets-[A-Za-z0-9_-]+\.js(?:$|\?)/,
      /board-grabs-[A-Za-z0-9_-]+\.js(?:$|\?)/,
      /shop-[A-Za-z0-9_-]+\.js(?:$|\?)/,
    ];
    const fallbacks = [
      'rider-appearance-DNU9b35Q.js', 'rider-appearance-B4twNbwO.js',
      'items-Ch5Hhb3T.js', 'items-C00BL2Sc.js',
      'season-PJ5-3ez6.js', 'item-assets-C9x393su.js',
      'board-grabs-DESZ9ta0.js', 'shop-B_aoub3j.js'
    ];
    const urls = [];
    for (const p of patterns) urls.push(...await chunkUrls(p, []));
    for (const name of fallbacks) {
      urls.push(new URL('/_next/static/chunks/' + name, location.origin).href);
    }

    const found = new Map();
    for (const url of urls) {
      try {
        const mod = await import(url);
        if (!slotMapper && typeof mod.j === 'function') slotMapper = mod.j;
        for (const key of Object.keys(mod)) {
          const value = mod[key];
          if (!Array.isArray(value)) continue;
          for (const item of value) {
            if (!item || typeof item !== 'object') continue;
            if (typeof item.value !== 'string' || !item.unlock) continue;
            found.set(item.value, item);
          }
        }
      } catch (_) { /* one chunk failing must not break the other */ }
    }

    catalog = [...found.values()];
    clearShopExclusions().catch(() => {});
    buildBest();
    if (!catalog.length && loadAttempts++ < 5) {
      setTimeout(() => loadCatalog().then(n => { if (n) apply(enabled); }), 500);
    }
    return catalog.length;
  }

  // The Item Shop has a second gate: two Sets in the shop chunk exclude 759
  // items from the listing entirely. They are not ownership checks, so the
  // score patch does not touch them. Clear them locally.
  async function clearShopExclusions() {
    let url = performance.getEntriesByType('resource').map(e => e.name)
      .find(n => /\/shop-[A-Za-z0-9_-]+\.js(?:$|\?)/.test(n));
    if (!url) {
      const src = await gameClientSource();
      const m = src.match(/_next\/static\/chunks\/(shop-[A-Za-z0-9_-]+\.js)/);
      if (m) url = new URL('/' + m[0], location.origin).href;
    }
    if (!url) return 0;
    try {
      const mod = await import(url);
      const values = new Set(catalog.map(i => i.value));
      let cleared = 0;
      for (const key of Object.keys(mod)) {
        const set = mod[key];
        if (!(set instanceof Set) || set.size < 50) continue;
        let hits = 0, checked = 0;
        for (const value of set) {
          if (checked++ >= 20) break;
          if (values.has(value)) hits++;
        }
        if (hits >= Math.min(20, checked) * 0.8) { set.clear(); cleared++; }
      }
      return cleared;
    } catch (_) { return 0; }
  }

  // Build the best-looking kit from the real catalog: the game's own slot
  // mapper tells us which outfit key each item belongs to.
  function buildBest() {
    bestBySlot = {};
    const ranks = { standard: 0, rare: 1, epic: 2, legendary: 3, mythic: 4 };
    for (const item of catalog) {
      let key = null;
      if (slotMapper) {
        try { const mapped = slotMapper(item); key = mapped && mapped.key; } catch (_) {}
      }
      if (!key) continue;
      const rank = ranks[item.rarity] || 0;
      const current = bestBySlot[key];
      if (!current || rank > current.rank) bestBySlot[key] = { value: item.value, rank };
    }
    return Object.keys(bestBySlot).length;
  }

  function slotKeyOf(item) {
    if (slotMapper) {
      try { const m = slotMapper(item); if (m && m.key) return m.key; } catch (_) {}
    }
    const raw = String(item.slot || item.category || item.type || '').toLowerCase();
    const found = OUTFIT_KEYS.find(k => raw.includes(k.replace(/item$/, '').toLowerCase()));
    return found || null;
  }

  // When the game hides the Locker behind a free-account wall, give the local
  // preview its own locker built from the same item catalog. Every tile equips
  // through the real engine, so the 3D rider renders the item normally.
  function mountLocalLocker() {
    const lock = document.querySelector('.bc-account-lock');
    if (!lock || !enabled || !catalog.length || document.getElementById('cork7-local-locker')) return;
    lock.style.display = 'none';

    if (!document.getElementById('cork7-local-locker-style')) {
      const st = document.createElement('style');
      st.id = 'cork7-local-locker-style';
      st.textContent = `
        #cork7-local-locker{display:flex;flex-direction:column;min-height:0;max-height:100%;gap:8px}
        #cork7-local-locker .c7l-title{font:700 11px "DM Sans",Arial,sans-serif;letter-spacing:.14em;text-transform:uppercase;color:#f7f6ef;opacity:.8}
        #cork7-local-locker .c7l-slots{display:flex;flex-wrap:wrap;gap:6px}
        #cork7-local-locker .c7l-slot{border:1px solid rgba(247,246,239,.22);border-radius:6px;background:rgba(16,43,53,.7);color:#f3f5ef;padding:4px 8px;font:700 9px "DM Sans",Arial,sans-serif;letter-spacing:.1em;text-transform:uppercase;cursor:pointer}
        #cork7-local-locker .c7l-slot[aria-pressed="true"]{background:#f7f6ef;color:#102b35}
        #cork7-local-locker .c7l-list{display:grid;grid-template-columns:repeat(auto-fill,minmax(92px,1fr));gap:6px;overflow:auto;max-height:46vh;padding-right:4px}
        #cork7-local-locker .c7l-item{border:1px solid rgba(247,246,239,.18);border-radius:7px;background:rgba(8,28,36,.8);color:#f3f5ef;padding:7px 6px;text-align:left;cursor:pointer;font:10px/1.3 "DM Sans",Arial,sans-serif;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
        #cork7-local-locker .c7l-item:hover{border-color:#f7f6ef;background:rgba(247,246,239,.1)}
        #cork7-local-locker .c7l-item[aria-pressed="true"]{border-color:#f7f6ef;background:#f7f6ef;color:#102b35;font-weight:700}
      `;
      document.head.appendChild(st);
    }

    const holder = document.createElement('div');
    holder.id = 'cork7-local-locker';
    const title = document.createElement('div');
    title.className = 'c7l-title';
    title.textContent = `Every skin · ${catalog.length} items · local preview`;
    const slots = document.createElement('div');
    slots.className = 'c7l-slots';
    const list = document.createElement('div');
    list.className = 'c7l-list';
    holder.append(title, slots, list);
    lock.parentElement?.insertBefore(holder, lock);

    const bySlot = {};
    for (const item of catalog) {
      const key = slotKeyOf(item);
      if (!key) continue;
      (bySlot[key] ||= []).push(item);
    }
    // If the live mapper did not classify anything, still expose the whole
    // catalog under one tab rather than an empty locker.
    if (!Object.keys(bySlot).length && catalog.length) bySlot['All'] = catalog.slice();
    let active = Object.keys(bySlot)[0] || '';
    const renderSlots = () => {
      slots.replaceChildren();
      for (const key of Object.keys(bySlot)) {
        const b = document.createElement('button');
        b.className = 'c7l-slot';
        b.textContent = key.replace(/Item$/, '');
        b.setAttribute('aria-pressed', String(key === active));
        b.onclick = () => { active = key; renderSlots(); renderList(); };
        slots.appendChild(b);
      }
    };
    const renderList = () => {
      list.replaceChildren();
      for (const item of bySlot[active] || []) {
        const b = document.createElement('button');
        b.className = 'c7l-item';
        b.textContent = item.name || item.label || item.value;
        b.title = item.value;
        b.setAttribute('aria-pressed', String(desiredOutfit?.[active] === item.value));
        b.onclick = () => {
          const slot = active === 'All' ? (slotKeyOf(item) || 'jacketItem') : active;
          desiredOutfit = { ...(desiredOutfit || {}), [slot]: item.value };
          const e = findEngine();
          if (e) { if (e.accountId == null) e.accountId = LOCAL_ACCOUNT; try { e.setOutfit(desiredOutfit); } catch (_) {} }
          renderList();
        };
        list.appendChild(b);
      }
    };
    renderSlots();
    renderList();
  }

  // Mutating the module-level item objects is enough: React reads them during
  // render, and the Locker's own gate sees score:0 on every slot.
  function apply(on) {
    for (const item of catalog) {
      const unlock = item.unlock;
      if (on) {
        if (!originalUnlock.has(item)) originalUnlock.set(item, unlock);
        // Every item shape: score, season, rarity, achievement, legacy.
        try { item.unlock = { score: 0 }; } catch (_) {}
      } else {
        const original = originalUnlock.get(item);
        if (original !== undefined) {
          try { item.unlock = original; } catch (_) {}
        }
      }
    }
    enabled = on;
    try { localStorage.setItem(LS_KEY, on ? '1' : '0'); } catch (_) {}
    if (!on && originalOutfit) {
      const e = findEngine();
      if (e) {
        if (e.accountId === LOCAL_ACCOUNT) { e.accountId = null; enginePatched = false; patchedEngine = null; }
        try { e.setOutfit(originalOutfit); } catch (_) {}
      }
    }
    repaint();
    patchEngine(on);
  }

  // A mutation alone doesn't schedule a React render. Tapping the Locker's own
  // section tabs changes its local state and forces a repaint with live data.
  function repaint() {
    const nav = document.querySelector('.bc-locker .lk-sections');
    if (!nav) return;
    const buttons = [...nav.querySelectorAll('button')];
    const active = buttons.find(b => b.getAttribute('aria-current') === 'page');
    if (!active) return;
    const other = buttons.find(b => b !== active && /outfit/i.test(b.textContent)) ||
                  buttons.find(b => b !== active);
    if (!other) return;
    other.click();
    setTimeout(() => { try { active.click(); } catch (_) {} }, 40);
  }

  // Belt-and-braces: if React still renders a locked tile (e.g. an item whose
  // unlock shape we did not match), clear the lock at DOM level. The click
  // handler is attached at the React root, so the tile equips normally.
  // Last resort: if tiles are still locked, the objects the game is rendering
  // are not the ones we patched (module instance mismatch). Walk the live
  // React fibers and patch the item objects the app actually holds.
  function repairFromFibers() {
    const seenObjects = new WeakSet();
    const patch = (obj, depth) => {
      if (!obj || typeof obj !== 'object' || depth > 6 || seenObjects.has(obj)) return;
      seenObjects.add(obj);
      if (typeof obj.value === 'string' && obj.unlock !== undefined) {
        if (!originalUnlock.has(obj)) originalUnlock.set(obj, obj.unlock);
        try { obj.unlock = { score: 0 }; } catch (_) {}
      }
      for (const key of Object.keys(obj)) {
        const v = obj[key];
        if (v && typeof v === 'object') patch(v, depth + 1);
      }
    };
    const roots = new Set();
    for (const el of document.querySelectorAll('*')) {
      for (const k of Object.keys(el)) if (k.startsWith('__reactFiber$')) roots.add(el[k]);
    }
    const seenFibers = new Set();
    const stack = [...roots];
    const push = f => { if (f && !seenFibers.has(f)) { seenFibers.add(f); stack.push(f); } };
    let guard = 0;
    while (stack.length && guard++ < 4000) {
      const f = stack.pop();
      patch(f.memoizedState, 0);
      patch(f.memoizedProps, 0);
      push(f.child); push(f.sibling); push(f.return);
    }
  }

  function unlockTiles() {
    const tiles = document.querySelectorAll(
      '.lk-item.is-locked, .sh-card.is-locked'
    );
    if (!tiles.length) return;
    repairFromFibers();
    for (const tile of tiles) {
      tile.classList.remove('is-locked');
      tile.removeAttribute('disabled');
      tile.setAttribute('aria-disabled', 'false');
      const label = tile.getAttribute('aria-label');
      if (label) tile.setAttribute('aria-label', label.replace(/, locked$/, ''));
    }
    repaint();
  }

  /* ------------------------------------------------------------ locker badge */

  function ensureStyle() {
    if (document.getElementById('cork7-every-skin-style')) return;
    const style = document.createElement('style');
    style.id = 'cork7-every-skin-style';
    style.textContent = `
      .lk-every-skin{
        flex:none;display:flex;align-items:center;gap:8px;
        margin:6px 4px 4px;padding:8px 11px;min-height:34px;
        border:1px solid rgba(247,246,239,.22);border-radius:8px;
        background:rgba(8,28,36,.86);backdrop-filter:blur(10px);
        color:#f3f5ef;font:700 10px/1.2 "DM Sans",Arial,sans-serif;
        letter-spacing:.12em;text-transform:uppercase;cursor:pointer;
        transition:background .18s,color .18s,border-color .18s,transform .18s;
      }
      .lk-every-skin:hover{border-color:rgba(247,246,239,.5);color:#fff;transform:translateY(-1px)}
      .lk-every-skin[aria-pressed="true"]{background:var(--bc-orange,#f7f6ef);color:#102b35;border-color:var(--bc-orange,#f7f6ef)}
      .lk-every-skin .lk-es-dot{width:7px;height:7px;border-radius:50%;background:#7d949b;flex:none}
      .lk-every-skin[aria-pressed="true"] .lk-es-dot{background:#2f8f70}
      .lk-every-skin small{margin-left:auto;letter-spacing:.02em;text-transform:none;font-weight:500;font-size:9px;opacity:.65}
    `;
    document.head.appendChild(style);
  }

  function mountBadge() {
    const locker = document.querySelector('.bc-locker');
    if (!locker) return;
    const controls = locker.querySelector('.bc-locker-controls');
    if (!controls || controls.querySelector('.lk-every-skin')) return;
    ensureStyle();

    const button = document.createElement('button');
    button.className = 'lk-every-skin';
    button.type = 'button';
    button.innerHTML =
      '<span class="lk-es-dot"></span><span>Every skin</span><small>local preview Â· v1.5</small>';
    button.setAttribute('aria-pressed', String(enabled));
    button.title = 'Visual only â€” nothing is bought or written to your account.';
    button.onclick = () => {
      apply(!enabled);
      button.setAttribute('aria-pressed', String(enabled));
    };
    controls.insertBefore(button, controls.firstChild);
  }

  function watchLocker() {
    if (observer) return;
    observer = new MutationObserver(() => {
      mountBadge();
      if (enabled) { unlockTiles(); mountLocalLocker(); }
    });
    observer.observe(document.body, { childList: true, subtree: true, attributes: true,
      attributeFilter: ['class', 'disabled'] });
    mountBadge();
    unlockTiles();
    mountLocalLocker();
  }

  /* ----------------------------------------------- engine / riding outfits */

  // The engine's setOutfit is `this.outfit = t(this.accountId ? e : null)`.
  // With no signed-in account it throws away any outfit and renders defaults,
  // so items equipped in the locker vanish the moment a run starts. The
  // existing try-on script works around this with a local-only account marker;
  // we do the same, but ONLY when there is no real account (signed out), so a
  // signed-in account / online identity is never touched.
  function findEngine() {
    if (engineRef && engineRef.outfit && !engineRef.destroyed) return engineRef;
    const roots = new Set();
    for (const el of document.querySelectorAll('*')) {
      for (const k of Object.keys(el)) if (k.startsWith('__reactFiber$')) roots.add(el[k]);
    }
    const seen = new Set();
    const stack = [...roots];
    const push = f => { if (f && !seen.has(f)) { seen.add(f); stack.push(f); } };
    while (stack.length) {
      const f = stack.pop();
      let h = f.memoizedState, guard = 0;
      while (h && guard++ < 100) {
        const v = h.memoizedState;
        if (v && typeof v === 'object' && v.current && typeof v.current === 'object' &&
            typeof v.current.setOutfit === 'function' && v.current.outfit) {
          engineRef = v.current;
          return engineRef;
        }
        h = h.next;
      }
      push(f.child); push(f.sibling); push(f.return);
    }
    return null;
  }

  // The locker's chosen outfit lives in a React state hook. Dispatching a
  // cloned copy re-runs the engine's `setOutfit(outfit)` effect, which then
  // applies the choice with the local marker in place.
  function outfitDispatch() {
    if (outfitHook && outfitHook.queue && typeof outfitHook.queue.dispatch === 'function') {
      return { state: outfitHook.memoizedState, dispatch: outfitHook.queue.dispatch };
    }
    const roots = new Set();
    for (const el of document.querySelectorAll('*')) {
      for (const k of Object.keys(el)) if (k.startsWith('__reactFiber$')) roots.add(el[k]);
    }
    const seen = new Set();
    const stack = [...roots];
    const push = f => { if (f && !seen.has(f)) { seen.add(f); stack.push(f); } };
    while (stack.length) {
      const f = stack.pop();
      let h = f.memoizedState, guard = 0;
      while (h && guard++ < 100) {
        const v = h.memoizedState;
        if (v && typeof v === 'object' && 'skiItem' in v && 'jacketItem' in v &&
            'ride' in v && h.queue && typeof h.queue.dispatch === 'function') {
          outfitHook = h;
          return { state: v, dispatch: h.queue.dispatch };
        }
        h = h.next;
      }
      push(f.child); push(f.sibling); push(f.return);
    }
    return null;
  }

  function reapplyOutfit() {
    const o = outfitDispatch();
    if (!o) return false;
    try { o.dispatch({ ...o.state }); return true; } catch (_) { return false; }
  }

  function inRun() {
    const t = document.body ? document.body.innerText : '';
    return t.includes('KM LEFT') || t.includes('GONDOLA') || t.includes('SCORE');
  }

  function patchEngine(on) {
    const engine = findEngine();
    if (!engine) return false;
    if (on && engine.accountId == null && engine !== patchedEngine) {
      engine.accountId = LOCAL_ACCOUNT;
      patchedEngine = engine;
      enginePatched = true;
      reapplyOutfit();
    } else if (!on && engine.accountId === LOCAL_ACCOUNT) {
      engine.accountId = null;
      patchedEngine = null;
      enginePatched = false;
      reapplyOutfit();
    }
    return true;
  }

  // The mountain can take longer than two minutes to load on a cold cache, so
  // keep watching for the life of the page. Only do the expensive fiber walk
  // once the run HUD is present; a 400 ms poll is otherwise nearly free.
  function watchEngine() {
    setInterval(() => { if (inRun()) patchEngine(enabled); }, 400);
  }

  // signed-in accounts can have their outfit re-fetched from the server when a
  // run starts. Keep the locally picked outfit on the rider by re-applying it
  // whenever the engine drifts away from it. Uses cached React refs, so it is
  // cheap after the first pass.
  function maintainOutfit() {
    if (!enabled || !inRun()) return;
    if (!Object.keys(bestBySlot).length && slotMapper && catalog.length) buildBest();
    const e = findEngine();
    if (!e || !e.outfit) return;
    if (!originalOutfit) originalOutfit = { ...e.outfit };
    const desired = { ...originalOutfit };
    for (const [key, best] of Object.entries(bestBySlot)) desired[key] = best.value;
    desiredOutfit = desired;
    const drift = Object.keys(bestBySlot).some(k => e.outfit[k] !== desired[k]);
    if (!drift) return;
    const wasNull = e.accountId == null;
    if (wasNull) e.accountId = LOCAL_ACCOUNT;
    try { e.setOutfit(desired); } catch (_) {}
    if (wasNull) { enginePatched = true; patchedEngine = e; }
  }

  function watchOutfit() {
    setInterval(maintainOutfit, 700);
  }

  /* ----------------------------------------------------------- diagnostics */

  window.__cork7EverySkin = {
    status: () => ({
      enabled,
      items: catalog.length,
      applied: catalog.filter(i => i.unlock && i.unlock.score === 0).length,
      lockedTiles: document.querySelectorAll('.bc-locker .lk-item.is-locked').length,
      localAccount: enginePatched
    }),
    reapply: reapplyOutfit,
    rebuild: buildBest,
    diag: () => ({
      version: '1.3.1',
      catalog: catalog.length,
      scoreZero: catalog.filter(i => i.unlock && i.unlock.score === 0).length,
      lockedTiles: document.querySelectorAll('.lk-item.is-locked, .sh-card.is-locked').length,
      localAccount: enginePatched,
      engine: (() => {
        const e = findEngine();
        return e ? { accountId: String(e.accountId), hasOutfit: !!e.outfit } : null;
      })(),
      inRun: inRun(),
      slots: Object.keys(bestBySlot).length,
      mapper: !!slotMapper,
      drift: (() => {
        const e = findEngine();
        if (!e || !desiredOutfit) return null;
        return Object.keys(bestBySlot).filter(k => e.outfit[k] !== desiredOutfit[k]);
      })(),
      renderer: document.querySelector('.bc-locker') ? 'locker-open' : 'locker-closed'
    }),
    apply,
    refresh: () => { repaint(); unlockTiles(); }
  };

  loadCatalog().then(count => {
    apply(enabled);
    watchLocker();
    watchEngine();
    watchOutfit();
    console.info(`[Every Skin] ${count} catalog items unlocked locally.`);
  }).catch(err => console.warn('[Every Skin] catalog load failed', err));

  /* Route/screen watcher: Cork7 is an SPA. Re-scan lazily loaded item chunks and
   * re-apply the local outfit whenever the screen or gamemode changes so the
   * look survives Yard, park, solo runs, online rooms and the shop. */
  let lastRoute = location.pathname + location.search;
  const reapplyAll = () => {
    if (!enabled) return;
    apply(true);
    repaint();
    unlockTiles();
    mountLocalLocker();
    const engine = findEngine();
    if (engine && desiredOutfit) {
      try { engine.setOutfit(desiredOutfit); } catch (_) {}
    }
  };
  const onRoute = () => {
    const route = location.pathname + location.search;
    if (route === lastRoute) return;
    lastRoute = route;
    setTimeout(() => {
      loadCatalog().then(n => { if (n) reapplyAll(); }).catch(() => reapplyAll());
    }, 250);
  };
  const origPush = history.pushState;
  const origReplace = history.replaceState;
  history.pushState = function (...args) { const r = origPush.apply(this, args); onRoute(); return r; };
  history.replaceState = function (...args) { const r = origReplace.apply(this, args); onRoute(); return r; };
  window.addEventListener('popstate', onRoute);
  setInterval(() => { if (enabled) reapplyAll(); }, 4000);
})();




