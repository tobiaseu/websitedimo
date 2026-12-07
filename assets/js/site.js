// Parti comuni a tutte le pagine: menu, footer, disegni, filtri.
import { renderDoodle, ensureGrainFilter } from './marks.js';
ensureGrainFilter();

const PAGES = [
  ['index.html', 'Home'], ['dimo.html', 'DIMO'], ['app.html', 'App'],
  ['build.html', 'Build'], ['community.html', 'Community'], ['about.html', 'About'],
];
const LINKS = {
  github: 'https://github.com/tobiaseu/lettore-disegni',
  reader: 'https://tobiaseu.github.io/lettore-disegni/v8.html',
};
const here = location.pathname.split('/').pop() || 'index.html';
const cur = h => (h === here ? ' aria-current="page"' : '');

// ---- Menu
const nav = document.querySelector('[data-nav]');
if (nav) {
  nav.className = 'nav';
  nav.innerHTML = `
    <a class="nav__logo" href="index.html"><img src="assets/img/inkody-logo.svg" alt="INKODY home" width="93" height="24"></a>
    <ul class="nav__links" id="menu">${PAGES.map(([h, t]) => `<li><a href="${h}"${cur(h)}>${t}</a></li>`).join('')}</ul>
    <div class="nav__right">
      <button class="btn btn--secondary btn--small nav__burger" aria-expanded="false" aria-controls="menu">Menu</button>
      <a class="btn btn--primary nav__play" href="play.html"${cur('play.html')}>Play</a>
    </div>`;
  const b = nav.querySelector('.nav__burger');
  b.addEventListener('click', () => {
    const open = nav.classList.toggle('is-open');
    b.setAttribute('aria-expanded', open); b.textContent = open ? 'Close' : 'Menu';
    document.body.style.overflow = open ? 'hidden' : '';
  });
  addEventListener('keydown', e => { if (e.key === 'Escape' && nav.classList.contains('is-open')) b.click(); });
}

// ---- Footer
const foot = document.querySelector('[data-footer]');
if (foot) {
  foot.className = 'footer';
  foot.innerHTML = `<div class="footer__in">
    <div><a class="footer__logo" href="index.html"><img src="assets/img/inkody-logo.svg" alt="INKODY" width="93" height="24"></a>
      <p class="small muted">© ${new Date().getFullYear()} INKODY · Politecnico di Torino</p></div>
    <nav class="footer__cols" aria-label="Footer">
      <div><h4>Product</h4><ul><li><a href="dimo.html">DIMO</a></li><li><a href="app.html">App</a></li><li><a href="play.html">Play</a></li></ul></div>
      <div><h4>Open</h4><ul><li><a href="build.html">Build</a></li><li><a href="${LINKS.github}" target="_blank" rel="noopener">GitHub ↗</a></li></ul></div>
      <div><h4>People</h4><ul><li><a href="community.html">Community</a></li><li><a href="community.html#forum">Forum</a></li><li><a href="about.html">About</a></li></ul></div>
    </nav></div>`;
}

// ---- Link condivisi
document.querySelectorAll('[data-link]').forEach(a => {
  a.href = LINKS[a.dataset.link];
  if (/^https?:/.test(a.href) && !a.href.includes(location.host)) { a.target = '_blank'; a.rel = 'noopener'; }
});

// ---- Disegni generati
document.querySelectorAll('svg[data-doodle]').forEach(renderDoodle);

// ---- Filtri galleria (Community)
const filters = document.querySelector('[data-filters]');
if (filters) {
  const items = [...document.querySelectorAll('[data-tags]')];
  filters.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    filters.querySelectorAll('button').forEach(x => {
      const on = x === b; x.setAttribute('aria-pressed', on);
      x.classList.toggle('btn--primary', on); x.classList.toggle('btn--secondary', !on);
    });
    const f = b.dataset.filter;
    items.forEach(it => { it.hidden = f !== 'all' && !it.dataset.tags.split(' ').includes(f); });
  });
}

// ---- Form contatto: apre la mail (nessun server per ora)
document.querySelectorAll('form[data-mailto]').forEach(form => form.addEventListener('submit', e => {
  e.preventDefault();
  const from = form.querySelector('input[type=email]').value;
  location.href = `mailto:${form.dataset.mailto}?subject=${encodeURIComponent('Hello INKODY')}&body=${encodeURIComponent('From: ' + from + '\n\n')}`;
}));
