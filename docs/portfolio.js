import { reveal, revealOnScroll } from './motion.js';
import { contactHref } from './contact-link.js';
import { categories, checked, client, httpsUrl, make, mediaLinks } from './data.js';

const work = document.querySelector('#work');
const workIntro = document.querySelector('#work-intro');
const about = document.querySelector('#about');
const grid = work.querySelector('.grid');
const filters = work.querySelector('.filters');
const status = work.querySelector('[role=status]');
const nav = document.querySelectorAll('nav button[data-view]');

function show(view) {
  const showingWork = view === 'work';
  const enteringAbout = !showingWork && about.hidden;
  work.hidden = !showingWork;
  about.hidden = showingWork;
  if (enteringAbout) {
    reveal(about.querySelector('h1'), { heading: true });
    reveal(about.querySelector('#about-copy'), { delay: 110 });
  }
  workIntro.hidden = !showingWork;
  for (const button of nav) button.setAttribute('aria-pressed', button.dataset.view === view);
}
for (const button of nav) button.onclick = () => show(button.dataset.view);
const workHeading = workIntro.querySelector('h1');
const workTitle = document.querySelector('#work-title');
reveal(workHeading, { heading: true });

const titleMotion = matchMedia('(hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference)');
workHeading.addEventListener('pointermove', event => {
  if (!titleMotion.matches || event.pointerType !== 'mouse') return;
  const bounds = workHeading.getBoundingClientRect();
  const x = (event.clientX - bounds.left) / bounds.width - .5;
  const y = (event.clientY - bounds.top) / bounds.height - .5;
  workTitle.style.setProperty('--title-shift-x', (x * 18).toFixed(2) + 'px');
  workTitle.style.setProperty('--title-shift-y', (y * 14).toFixed(2) + 'px');
  workTitle.style.setProperty('--title-angle', (x * 1.4).toFixed(2) + 'deg');
});
function resetTitleMotion() {
  workTitle.style.removeProperty('--title-shift-x');
  workTitle.style.removeProperty('--title-shift-y');
  workTitle.style.removeProperty('--title-angle');
}
workHeading.addEventListener('pointerleave', resetTitleMotion);
titleMotion.addEventListener('change', resetTitleMotion);

function renderTile(project, index, cover) {
  const tile = make(grid, 'figure', '', 'tile');
  tile.dataset.category = project.category;
  const frame = make(tile, 'div', '', 'frame');
  if (cover) {
    const image = make(frame, 'img');
    image.src = cover;
    image.alt = '';
    image.loading = index ? 'lazy' : 'eager';
  } else {
    make(frame, 'div', project.title, 'placeholder').setAttribute('aria-hidden', 'true');
  }
  make(frame, 'span', '/ ' + String(index + 1).padStart(2, '0'), 'num');
  if (project.summary) {
    const hover = make(frame, 'div', '', 'case-hover');
    hover.setAttribute('aria-hidden', 'true');
    make(hover, 'p', '— ' + project.summary, project.summary.length > 115 ? 'case-hover-long' : '');
  }

  const caption = make(tile, 'figcaption');
  const label = make(caption, 'div', '', 'caption');
  make(label, 'strong', project.title);
  make(label, 'span', categories(project.category).at(-1) || '', 'meta');
  if (project.summary) make(caption, 'p', project.summary, 'card-teaser').id = 'teaser-' + project.id;

  const link = make(tile, 'a', '', 'case-link');
  link.href = './case/?id=' + encodeURIComponent(project.id);
  link.setAttribute('aria-label', project.title + ' — открыть проект');
  if (project.summary) link.setAttribute('aria-describedby', 'teaser-' + project.id);
  revealOnScroll(tile);
}

function renderFilters(values) {
  if (!values.length) return;
  filters.hidden = false;
  const entries = [[null, 'Everything'], ...values.map(value => [value, value])];
  for (const [value, label] of entries) {
    const button = make(filters, 'button', label);
    button.type = 'button';
    button.setAttribute('aria-pressed', value === null);
    button.onclick = () => {
      for (const item of filters.children) item.setAttribute('aria-pressed', item === button);
      for (const tile of grid.querySelectorAll('[data-category]')) {
        const wasHidden = tile.hidden;
        tile.hidden = value !== null && !categories(tile.dataset.category).includes(value);
        if (wasHidden && !tile.hidden) revealOnScroll(tile);
      }
      const reelTile = grid.querySelector('#showreel');
      if (reelTile) reelTile.hidden = value !== null;
    };
  }
}

async function loadWork() {
  try {
    const projects = checked(await client.from('portfolio_cases')
      .select('id,title,category,summary,cover_path')
      .eq('published', true).order('sort_order').order('published_at').order('id'));

    const covers = await mediaLinks(projects.map(project => project.cover_path)).catch(() => new Map());
    projects.forEach((project, index) => renderTile(project, index, covers.get(project.cover_path)));
    renderFilters([...new Set(projects.flatMap(project => categories(project.category)))].sort());
    status.textContent = projects.length ? '' : 'Пока нет опубликованных кейсов.';
    show(document.querySelector('[aria-pressed=true][data-view]')?.dataset.view || 'work');
  } catch {
    status.textContent = 'Не удалось загрузить работы. Обновите страницу, чтобы повторить.';
  }
}

void loadWork();

async function loadShowreel() {
  try {
    const reel = checked(await client.from('portfolio_showreel')
      .select('video_path,video_url').eq('id', 1).eq('published', true).maybeSingle());
    if (!reel) return;
    const urls = await mediaLinks([reel.video_path]).catch(() => new Map());
    const source = urls.get(reel.video_path) || httpsUrl(reel.video_url);
    if (!source) return;

    const section = document.querySelector('#showreel-template').content.firstElementChild.cloneNode(true);
    const trigger = section.querySelector('button');
    const preview = section.querySelector('video');
    const dialog = document.querySelector('#reel-dialog');
    const player = dialog.querySelector('video');
    const previewLength = 4;
    const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
    const stopPreview = () => {
      preview.pause();
      if (preview.currentTime > 0) preview.currentTime = 0;
    };
    section.addEventListener('pointerenter', event => {
      if (event.pointerType === 'touch' || reducedMotion.matches || dialog.open) return;
      void preview.play().catch(() => {});
    });
    section.addEventListener('pointerleave', stopPreview);
    preview.addEventListener('timeupdate', () => {
      if (preview.currentTime >= previewLength) preview.currentTime = 0;
    });
    preview.addEventListener('loadedmetadata', () => {
      if (!Number.isFinite(preview.duration)) return;
      const seconds = Math.floor(preview.duration);
      const minutes = String(Math.floor(seconds / 60)).padStart(2, '0');
      section.querySelector('#reel-duration').textContent = minutes + ':' + String(seconds % 60).padStart(2, '0');
    }, { once: true });
    preview.loop = true;
    preview.src = source;
    trigger.onclick = () => {
      stopPreview();
      if (!player.getAttribute('src')) player.src = source;
      dialog.showModal();
      void player.play().catch(() => {});
    };
    dialog.onclose = () => player.pause();
    for (const button of nav) button.addEventListener('click', () => {
      stopPreview();
      if (dialog.open) dialog.close();
    });
    section.hidden = filters.firstElementChild?.getAttribute('aria-pressed') === 'false';
    grid.prepend(section);
    revealOnScroll(section);
  } catch {
    // The works and About remain available if the showreel cannot load.
  }
}

void loadShowreel();

async function loadAbout() {
  try {
    const record = checked(await client.from('portfolio_about').select('title,body').eq('id', 1).single());
    document.querySelector('#about-title').textContent = record.title;
    document.querySelector('#about-copy').textContent = record.body;
  } catch {
    // Keep the text provided by the page if Supabase is unavailable.
  }
}

void loadAbout();

async function loadHome() {
  try {
    const home = checked(await client.from('portfolio_home')
      .select('headline,contact_intro,contacts').eq('id', 1).single());
    document.querySelector('#work-title').textContent = home.headline;
    const block = document.querySelector('#home-contacts');
    const intro = block.querySelector('#contact-intro');
    const links = block.querySelector('#contact-links');
    intro.textContent = home.contact_intro;
    intro.hidden = !home.contact_intro;
    for (const contact of home.contacts) {
      const href = contactHref(contact?.href);
      if (!href || typeof contact.label !== 'string' || !contact.label.trim()) continue;
      make(make(links, 'li'), 'a', contact.label).href = href;
    }
    block.hidden = intro.hidden && !links.childElementCount;
    if (!block.hidden) reveal(block, { delay: 75 });
  } catch {
    // The default heading stays visible if the settings cannot load.
  }
}

void loadHome();
