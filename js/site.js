const $ = s => document.querySelector(s);
const nav = $('#site-navigation'), toggle = $('#mobile-menu-toggle'), overlay = $('.menu-overlay');
const phone = matchMedia('(max-width: 991px)');
const setMenu = open => {
  nav.classList.toggle('active', open); overlay.classList.toggle('active', open);
  document.body.classList.toggle('menu-open', open);
  toggle.setAttribute('aria-expanded', open);
  nav.setAttribute('aria-hidden', phone.matches && !open);
  nav.inert = phone.matches && !open;
};
toggle.addEventListener('click', () => { setMenu(true); $('#mobile-menu-close').focus(); });
$('#mobile-menu-close').addEventListener('click', () => { setMenu(false); toggle.focus(); });
overlay.addEventListener('click', () => setMenu(false));
phone.addEventListener('change', () => setMenu(false));
setMenu(false);

for (const a of document.querySelectorAll('.menu-item-has-children > a')) {
  const flip = e => {
    e.preventDefault();
    if (!phone.matches) return;
    const sub = a.parentElement.querySelector('.sub-menu'), open = sub.style.display !== 'block';
    sub.style.display = open ? 'block' : ''; a.setAttribute('aria-expanded', open);
  };
  a.insertAdjacentHTML('afterend', '<span class="down-arrow" aria-hidden="true"><svg fill="none" viewBox="0 0 24 24" stroke="currentColor" width="16" height="16"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.5" d="M19.5 8.25l-7.5 7.5-7.5-7.5"/></svg></span>');
  a.addEventListener('click', flip); a.nextElementSibling.addEventListener('click', flip);
}

const search = $('#search-modal'), searchBtn = $('.search-icon');
const setSearch = open => { search.style.display = open ? 'flex' : 'none'; open ? search.querySelector('[type=search]').focus() : searchBtn.focus(); };
searchBtn.addEventListener('click', () => setSearch(true));
$('.search-modal-close').addEventListener('click', () => setSearch(false));
search.addEventListener('click', e => { if (e.target === search) setSearch(false); });
addEventListener('keydown', e => {
  if (e.key !== 'Escape') return;
  if (search.style.display === 'flex') setSearch(false);
  if (nav.classList.contains('active')) { setMenu(false); toggle.focus(); }
});

const slider = $('.testimonial-slider'), slides = [...slider.children];
const dots = document.createElement('ul'); dots.className = 'slick-dots';
slides.forEach((s, i) => {
  const li = document.createElement('li'), b = document.createElement('button');
  b.type = 'button'; b.setAttribute('aria-label', `Show story ${i + 1} of ${slides.length}`);
  b.addEventListener('click', () => slider.scrollTo({ left: s.offsetLeft - slides[0].offsetLeft, behavior: 'smooth' }));
  li.append(b); dots.append(li);
});
slider.after(dots);
const mark = () => { const n = Math.round(slider.scrollLeft / slider.clientWidth); [...dots.children].forEach((d, i) => d.classList.toggle('slick-active', i === n)); };
slider.addEventListener('scroll', mark, { passive: true }); mark();

const mail = $('.protected-email');
mail.addEventListener('click', e => { e.preventDefault(); location.href = 'mailto:' + atob(mail.dataset.email); });

// the row slides by half its width, so it needs a second copy
const row = $('.features-grid');
for (const item of [...row.children]) { const copy = item.cloneNode(true); copy.setAttribute('aria-hidden', 'true'); row.append(copy); }
