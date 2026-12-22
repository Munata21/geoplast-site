// ── Sale ("акция") ────────────────────────────────────────────────────────────
// sale_percent lowers the product and all its sizes by that percent (prices in the DB stay the original)
function salePct(p) { const s = parseFloat(p && p.sale_percent) || 0; return s > 0 && s < 100 ? s : 0; }
function salePrice(price, pct) { return pct ? Math.round(price * (100 - pct)) / 100 : price; }

// ── Visitor statistics (anonymous, no cookies) ───────────────────────────────
let _lastCartTrack = {};
function trackEvent(event, productId) {
  try {
    const body = { event, path: location.pathname, product_id: productId || null };
    if (event === 'view') {
      const ref = document.referrer;
      if (ref && !ref.startsWith(location.origin)) body.ref = ref;
      const utm = new URLSearchParams(location.search).get('utm_source') || (new URLSearchParams(location.search).get('fbclid') ? 'facebook' : '');
      if (utm) body.utm = utm;
    }
    const data = JSON.stringify(body);
    if (navigator.sendBeacon) navigator.sendBeacon('/api/track', new Blob([data], { type: 'application/json' }));
    else fetch('/api/track', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: data, keepalive: true });
  } catch (e) {}
}

// ── Cart ─────────────────────────────────────────────────────────────────────
const Cart = {
  key: 'geoplast_cart',
  get() { try { return JSON.parse(localStorage.getItem(this.key)) || []; } catch { return []; } },
  save(items) { localStorage.setItem(this.key, JSON.stringify(items)); Cart.updateHeader(); },
  count() { return this.get().reduce((s, i) => s + i.qty, 0); },
  total() { return this.get().reduce((s, i) => s + i.price * i.qty, 0); },

  add(product, variation) {
    const items = this.get();
    const cartKey = `${product.id}-${variation ? variation.id : 0}`;
    const ex = items.find(i => i.cart_key === cartKey);
    const price = salePrice(product.price + (variation ? (variation.price_modifier || 0) : 0), salePct(product));
    if (ex) { ex.qty += 1; ex.price = price; }
    else {
      const name = variation ? `${product.name} — ${variation.name}` : product.name;
      items.push({ id: product.id, cart_key: cartKey, variation_id: variation?.id || null,
        variation_name: variation?.name || null, name, price, image: product.image, code: product.code, qty: 1 });
    }
    this.save(items);
    if (!_lastCartTrack[product.id] || Date.now() - _lastCartTrack[product.id] > 3000) {
      _lastCartTrack[product.id] = Date.now();
      trackEvent('add_to_cart', product.id);
    }
    const label = variation ? `${product.name} (${variation.name})` : product.name;
    showToast(`✅ "${label.slice(0, 45)}" добавен в количката`, 'success');
  },

  remove(cartKey) {
    this.save(this.get().filter(i => (i.cart_key || `${i.id}-0`) !== cartKey));
  },

  updateQty(cartKey, qty) {
    const items = this.get();
    const item = items.find(i => (i.cart_key || `${i.id}-0`) === cartKey);
    if (item) { item.qty = Math.max(1, parseInt(qty) || 1); this.save(items); }
  },

  clear() { localStorage.removeItem(this.key); this.updateHeader(); },

  updateHeader() {
    const el = document.getElementById('cart-count');
    if (el) {
      const n = this.count();
      el.textContent = n;
      el.style.display = n > 0 ? 'inline' : 'none';
    }
  }
};

// ── reCAPTCHA v3 (loaded only when the server has keys configured) ────────────
let recaptchaSiteKey = '';
async function initRecaptcha() {
  try {
    const { siteKey } = await fetch('/api/recaptcha-key').then(r => r.json());
    if (!siteKey) return;
    recaptchaSiteKey = siteKey;
    const s = document.createElement('script');
    s.src = 'https://www.google.com/recaptcha/api.js?hl=bg&render=' + encodeURIComponent(siteKey);
    s.async = true;
    document.head.appendChild(s);
  } catch {}
}
async function recaptchaToken() {
  if (!recaptchaSiteKey || !window.grecaptcha) return '';
  try {
    return await new Promise((resolve, reject) =>
      grecaptcha.ready(() => grecaptcha.execute(recaptchaSiteKey, { action: 'contact' }).then(resolve, reject)));
  } catch { return ''; }
}

// ── Toast ─────────────────────────────────────────────────────────────────────
function showToast(msg, type = 'success') {
  let t = document.getElementById('toast');
  if (!t) {
    t = document.createElement('div');
    t.id = 'toast';
    t.className = 'toast';
    document.body.appendChild(t);
  }
  t.textContent = msg;
  t.className = `toast ${type} show`;
  clearTimeout(t._timer);
  t._timer = setTimeout(() => t.classList.remove('show'), 3200);
}

// ── Product rendering ─────────────────────────────────────────────────────────
function productCard(p) {
  const pct = salePct(p);
  const badge = pct ? `<div class="product-badge">АКЦИЯ -${pct}%</div>`
    : p.old_price ? `<div class="product-badge">-${Math.round((1 - p.price/p.old_price)*100)}%</div>` : '';
  const oldP  = pct ? `<span class="price-old" id="varold-${p.id}">${p.price.toFixed(2)} €</span>`
    : p.old_price ? `<span class="price-old">${p.old_price.toFixed(2)} €</span>` : '';
  const imgEl = p.image
    ? `<img src="${p.image}" alt="${esc(p.name)}" loading="lazy" style="cursor:pointer" onclick="location.href='/product.html?id=${p.id}'">`
    : `<span onclick="location.href='/product.html?id=${p.id}'" style="cursor:pointer;font-size:52px">${getCatEmoji(p.category)}</span>`;
  const hasVars = p.var_count > 0;
  const varPicker = hasVars ? `
    <div class="var-picker" id="varpick-${p.id}" style="display:none">
      <label class="var-label">Размер:</label>
      <select class="var-select" id="varsel-${p.id}">
        <option value="">— Изберете размер —</option>
      </select>
      <div class="var-qty-note" id="varqty-${p.id}" style="font-size:11px;color:#888;margin-top:3px"></div>
    </div>` : '';
  return `
    <div class="product-card" data-id="${p.id}">
      ${badge}
      <div class="delivery-badge">🚚 Безплатна доставка</div>
      <div class="product-img">${imgEl}</div>
      <div class="product-body">
        <div class="product-brand">Геопласт</div>
        <a href="/product.html?id=${p.id}" class="product-name" style="display:block;color:inherit">${esc(p.name)}</a>
        <div class="product-code">${p.code ? `Код: ${esc(p.code)}` : ''}</div>
        <div class="product-unit-note">${p.unit === 'бр.' ? 'Цена за брой · с ДДС' : 'Цена за кашон · с ДДС'}</div>
        <div class="product-price">
          <span class="price-new" id="varprice-${p.id}" data-base="${p.price}" data-sale="${pct}">${salePrice(p.price, pct).toFixed(2)} €</span>
          ${oldP}
        </div>
        ${varPicker}
        <button class="btn-buy" onclick="addToCart(${p.id}, ${hasVars})" data-pid="${p.id}">
          🛒 Добави
        </button>
      </div>
    </div>`;
}

// ── Image lightbox ────────────────────────────────────────────────────────────
function openImgModal(src, name) {
  let m = document.getElementById('img-modal');
  if (!m) {
    m = document.createElement('div');
    m.id = 'img-modal';
    m.className = 'img-modal';
    m.innerHTML = '<div class="img-modal-box"><button class="img-modal-close" onclick="closeImgModal()">✕</button><img id="img-modal-img" src="" alt=""><div id="img-modal-name"></div></div>';
    m.addEventListener('click', e => { if (e.target === m) closeImgModal(); });
    document.body.appendChild(m);
  }
  document.getElementById('img-modal-img').src = src;
  document.getElementById('img-modal-name').textContent = name;
  m.classList.add('show');
  document.body.style.overflow = 'hidden';
}

function closeImgModal() {
  const m = document.getElementById('img-modal');
  if (m) m.classList.remove('show');
  document.body.style.overflow = '';
}

// ── Scroll to products ────────────────────────────────────────────────────────
function scrollToProducts() {
  const sec = document.getElementById('products-section');
  if (sec) setTimeout(() => sec.scrollIntoView({ behavior: 'smooth', block: 'start' }), 80);
}

function getCatEmoji(cat) {
  const map = { 'dubeli-izolacia': '🔩', 'dubeli-kabelni': '🔗', 'fiksatori-armatura': '🔧', 'ogranicheteli': '🧱', 'klin-fugi': '📐' };
  return map[cat] || '📦';
}

function esc(s) {
  return String(s || '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
}

// ── Load products ─────────────────────────────────────────────────────────────
async function loadProducts(params = {}) {
  const grid = document.getElementById('products-grid');
  if (!grid) return;
  grid.innerHTML = '<div class="loading"><div class="spinner"></div><br>Зареждане...</div>';
  const qs = new URLSearchParams(params).toString();
  try {
    const res = await fetch(`/api/products${qs ? '?' + qs : ''}`);
    const products = await res.json();
    if (!products.length) {
      grid.innerHTML = '<div class="loading">Няма намерени продукти</div>';
      return;
    }
    grid.innerHTML = products.map(productCard).join('');
  } catch (e) {
    grid.innerHTML = '<div class="loading">Грешка при зареждане</div>';
  }
}

// ── Add to cart ───────────────────────────────────────────────────────────────
async function addToCart(id, hasVars) {
  try {
    const res = await fetch(`/api/products/${id}`);
    const p = await res.json();

    if (hasVars || p.var_count > 0) {
      const picker = document.getElementById(`varpick-${id}`);
      const sel = document.getElementById(`varsel-${id}`);

      // First time: populate the select and show picker
      if (picker && sel.options.length <= 1) {
        p.variations.forEach(v => {
          const opt = document.createElement('option');
          opt.value = v.id;
          opt.textContent = v.name + (v.description ? ` — ${v.description}` : '');
          opt.dataset.name = v.name;
          opt.dataset.priceModifier = v.price_modifier || 0;
          sel.appendChild(opt);
        });
        sel.addEventListener('change', () => {
          const qtyEl = document.getElementById(`varqty-${id}`);
          const priceEl = document.getElementById(`varprice-${id}`);
          const opt = sel.options[sel.selectedIndex];
          if (qtyEl && opt.value) qtyEl.textContent = opt.text.split(' — ')[1] || '';
          if (priceEl && opt.value) {
            const mod = parseFloat(opt.dataset.priceModifier || 0);
            const basePrice = parseFloat(priceEl.dataset.base);
            const pct = parseFloat(priceEl.dataset.sale) || 0;
            const finalPrice = basePrice + mod;
            priceEl.textContent = salePrice(finalPrice, pct).toFixed(2) + ' €';
            const oldEl = document.getElementById(`varold-${id}`);
            if (oldEl) oldEl.textContent = finalPrice.toFixed(2) + ' €';
          }
        });
      }
      if (picker) picker.style.display = '';

      // Require selection
      if (!sel || !sel.value) {
        showToast('Моля, изберете размер', 'error');
        return;
      }

      const varId = parseInt(sel.value);
      const variation = p.variations.find(v => v.id === varId);
      Cart.add(p, variation);
    } else {
      Cart.add(p, null);
    }
  } catch (e) {
    showToast('Грешка при добавяне', 'error');
  }
}

// ── Settings / Logo ───────────────────────────────────────────────────────────
async function loadSettings() {
  try {
    const s = await (await fetch('/api/settings')).json();
    const logoEl = document.getElementById('site-logo');
    if (logoEl && s.logo) {
      logoEl.innerHTML = `<img src="${s.logo}" alt="Геопласт лого">`;
    }
    const ann = document.getElementById('announcement-text');
    if (ann && s.announcement) ann.textContent = s.announcement;
    const p1 = document.getElementById('hdr-phone');
    if (p1 && s.phone1) { p1.textContent = s.phone1; p1.href = `tel:${s.phone1.replace(/\s/g, '')}`; }
    // Popup
    if (s.popup_title) {
      const pt = document.getElementById('popup-title');
      if (pt) pt.textContent = s.popup_title;
    }
    if (s.popup_text) {
      const pp = document.getElementById('popup-text');
      if (pp) pp.textContent = s.popup_text;
    }
    return s;
  } catch { return {}; }
}

// ── Email popup ───────────────────────────────────────────────────────────────
function initPopup() {
  if (sessionStorage.getItem('popup_shown')) return;
  setTimeout(() => {
    const overlay = document.getElementById('email-popup');
    if (overlay) {
      overlay.classList.add('show');
      sessionStorage.setItem('popup_shown', '1');
    }
  }, 5000);
}

function closePopup() {
  const overlay = document.getElementById('email-popup');
  if (overlay) overlay.classList.remove('show');
}

async function subscribePopup(e) {
  e.preventDefault();
  const input = document.getElementById('popup-email');
  const email = input?.value?.trim();
  if (!email) return;
  try {
    const res = await fetch('/api/subscribe', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email })
    });
    if (res.ok) {
      closePopup();
      showToast('✅ Успешно абонирани! Проверете имейла си.', 'success');
    }
  } catch { showToast('Грешка при абонамент', 'error'); }
}

// ── Category filter ───────────────────────────────────────────────────────────
let currentCategory = 'all';
let searchTimeout;

function filterByCategory(cat, linkEl) {
  currentCategory = cat;
  document.querySelectorAll('.cat-item > a, .cat-card').forEach(el => el.classList.remove('active'));
  if (linkEl) linkEl.classList.add('active');
  loadProducts({ category: cat === 'all' ? '' : cat });
  const sec = document.getElementById('products-section');
  if (sec) setTimeout(() => sec.scrollIntoView({ behavior: 'smooth', block: 'start' }), 80);
}

function handleSearch(val) {
  clearTimeout(searchTimeout);
  searchTimeout = setTimeout(() => {
    loadProducts({ search: val, category: currentCategory === 'all' ? '' : currentCategory });
  }, 350);
}

// ── getCatEmoji update ────────────────────────────────────────────────────────
function getCatEmoji(cat) {
  const map = {
    'dubeli-izolacia': '🔩',
    'dubeli-kabelni': '🔗',
    'fiksatori-armatura': '🔧',
    'ogranicheteli': '🧱',
    'klin-fugi': '📐',
    'samoniveliraschi': '📏',
  };
  return map[cat] || '📦';
}

// ── Fade-in on scroll ─────────────────────────────────────────────────────────
function initFadeIn() {
  const els = document.querySelectorAll('.fade-in');
  if (!els.length) return;
  const obs = new IntersectionObserver((entries) => {
    entries.forEach(e => {
      if (e.isIntersecting) {
        e.target.classList.add('visible');
        obs.unobserve(e.target);
      }
    });
  }, { threshold: 0.08 });
  els.forEach((el, i) => {
    el.style.transitionDelay = (i * 0.05) + 's';
    obs.observe(el);
  });
}

// ── Mobile categories panel ───────────────────────────────────────────────────
function initMobileCats() {
  const btn = document.getElementById('mobile-cats-btn');
  const panel = document.getElementById('mobile-cats-panel');
  if (!btn || !panel) return;
  btn.addEventListener('click', () => panel.classList.toggle('open'));
}

// ── Scroll padding to compensate for sticky header ────────────────────────────
function updateScrollPadding() {
  const hdr = document.querySelector('.header');
  if (hdr) document.documentElement.style.scrollPaddingTop = (hdr.offsetHeight + 8) + 'px';
}

// ── Init ──────────────────────────────────────────────────────────────────────
document.addEventListener('DOMContentLoaded', () => {
  updateScrollPadding();
  window.addEventListener('resize', updateScrollPadding);
  Cart.updateHeader();
  loadSettings();
  if (document.getElementById('products-grid')) {
    loadProducts();
  }
  initFadeIn();
  initMobileCats();
  const pid = location.pathname === '/product.html' ? new URLSearchParams(location.search).get('id') : null;
  trackEvent('view', pid);
});
