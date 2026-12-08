const html = document.documentElement;

function setIcons() {
  const dark = html.dataset.theme === 'dark';
  for (const b of document.querySelectorAll('.theme-toggle')) {
    b.innerHTML = `<svg><use href="#i-${dark ? 'sun' : 'moon'}"/></svg>`;
    b.setAttribute('aria-label', dark ? 'Switch to light mode' : 'Switch to dark mode');
  }
}
setIcons();
for (const b of document.querySelectorAll('.theme-toggle')) b.addEventListener('click', () => {
  html.dataset.theme = html.dataset.theme === 'dark' ? 'light' : 'dark';
  setIcons();
  document.dispatchEvent(new Event('themechange'));
});

const bar = document.getElementById('topbar');
new IntersectionObserver(([e]) => bar.classList.toggle('on', !e.isIntersecting), { rootMargin: '-40px 0px 0px 0px' })
  .observe(document.querySelector('.hero .buttons'));
const links = [...bar.querySelectorAll('nav a')];
const secObs = new IntersectionObserver(es => {
  for (const e of es) if (e.isIntersecting) for (const a of links) a.classList.toggle('here', a.getAttribute('href') === '#' + e.target.id);
}, { rootMargin: '-45% 0px -50% 0px' });
for (const a of links) secObs.observe(document.querySelector(a.getAttribute('href')));

for (const b of document.querySelectorAll('[data-copy]')) b.addEventListener('click', async () => {
  const text = document.getElementById(b.dataset.copy).textContent;
  try { await navigator.clipboard.writeText(text); } catch (e) {
    const r = document.createRange(); r.selectNodeContents(document.getElementById(b.dataset.copy));
    getSelection().removeAllRanges(); getSelection().addRange(r); document.execCommand('copy');
  }
  const label = b.querySelector('span'); label.textContent = 'Copied'; setTimeout(() => { label.textContent = 'Copy'; }, 1600);
});

const box = document.getElementById('lightbox'), boxImg = box.querySelector('img');
for (const img of document.querySelectorAll('.fig img')) img.addEventListener('click', () => {
  boxImg.src = img.currentSrc || img.src; boxImg.alt = img.alt; box.showModal();
});
box.addEventListener('click', () => box.close());
