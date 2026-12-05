import { caseFields, checked, client, configured, httpsUrl, mediaLinks } from './data.js';

const work = document.querySelector('#work');
const about = document.querySelector('#about');
const detail = document.querySelector('#case');
const nav = document.querySelectorAll('nav button');
const grid = work.querySelector('.grid');
const filters = work.querySelector('.filters');
const status = work.querySelector('[role=status]');

function show(section) {
  for (const element of [work, about, detail]) element.hidden = element !== section;
  for (const button of nav) button.setAttribute('aria-pressed', button.dataset.view === section.id);
}

for (const button of nav) {
  button.onclick = () => {
    const url = new URL(location.href);
    url.searchParams.delete('case');
    history.replaceState(null, '', url);
    show(button.dataset.view === 'about' ? about : work);
    if (!work.dataset.loaded && button.dataset.view === 'work') void loadWork();
  };
}

function add(parent, tag, content = '', className = '') {
  const element = document.createElement(tag);
  element.textContent = content;
  element.className = className;
  parent.append(element);
  return element;
}

function renderTile(project, index, cover) {
  const tile = add(grid, 'figure', '', 'tile');
  tile.dataset.category = project.category;
  const frame = add(tile, 'div', '', cover ? 'frame' : 'frame empty');
  if (cover) {
    const image = add(frame, 'img');
    image.src = cover;
    image.alt = '';
    image.loading = 'lazy';
  } else {
    add(frame, 'span', project.title, 'meta');
  }
  add(frame, 'span', '/ ' + String(index + 1).padStart(2, '0'), 'num');
  if (project.summary && cover) add(frame, 'p', project.summary, 'desc');
  const caption = add(tile, 'figcaption', '', 'caption');
  add(caption, 'strong', project.title);
  add(caption, 'span', project.category, 'meta');
  const link = add(tile, 'a', '', 'case-link');
  link.href = './?case=' + encodeURIComponent(project.id);
  link.setAttribute('aria-label', project.title);
}

function renderFilters(categories) {
  if (!categories.length) return;
  filters.hidden = false;
  const entries = [[null, 'Everything'], ...categories.map(category => [category, category])];
  for (const [value, label] of entries) {
    const button = add(filters, 'button', label);
    button.type = 'button';
    button.setAttribute('aria-pressed', value === null);
    button.onclick = () => {
      for (const item of filters.children) item.setAttribute('aria-pressed', item === button);
      for (const tile of grid.children) tile.hidden = value !== null && tile.dataset.category !== value;
    };
  }
}

async function loadWork() {
  if (work.dataset.loaded) return;
  work.dataset.loaded = 'true';
  try {
    if (configured && !client) throw new Error('SDK unavailable');
    const projects = client ? checked(await client.from('portfolio_cases')
      .select('id,title,category,summary,cover_path')
      .eq('published', true).order('published_at', { ascending: false }).order('id')) : [];
    const covers = await mediaLinks(projects.map(project => project.cover_path)).catch(() => new Map());
    projects.forEach((project, index) => renderTile(project, index, covers.get(project.cover_path)));
    renderFilters([...new Set(projects.map(project => project.category).filter(Boolean))].sort());
    status.textContent = projects.length ? '' : 'No projects published yet.';
  } catch {
    delete work.dataset.loaded;
    status.textContent = 'Could not load projects. Try again in a moment.';
  }
}

async function loadCase(id) {
  show(detail);
  const message = detail.querySelector('[role=status]');
  message.textContent = 'Loading project…';
  try {
    const validId = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(id);
    const project = client && validId ? checked(await client.from('portfolio_cases')
      .select(caseFields).eq('id', id).eq('published', true).maybeSingle()) : null;
    if (!project) {
      message.textContent = 'Project not found.';
      return;
    }
    detail.querySelector('h1').textContent = project.title;
    detail.querySelector('.category').textContent = project.category;
    detail.querySelector('.description').textContent = project.description || project.summary;
    document.title = project.title + ' — Motion Index';

    const paths = [project.cover_path, project.video_path];
    const urls = await mediaLinks(paths);
    const cover = urls.get(project.cover_path);
    const video = urls.get(project.video_path) || httpsUrl(project.video_url);
    const wrapper = detail.querySelector('.media');
    if (video) {
      const player = add(wrapper, 'video');
      player.controls = true;
      player.playsInline = true;
      player.preload = 'none';
      if (cover) player.poster = cover;
      player.src = video;
      player.onerror = () => { message.textContent = 'Video unavailable. Reload the page to try again.'; };
    } else if (cover) {
      const image = add(wrapper, 'img');
      image.src = cover;
      image.alt = project.title;
    }
    message.textContent = paths.some(path => path && !urls.has(path)) ? 'Some media is unavailable.' : '';
  } catch {
    message.textContent = 'Could not load this project. Try again in a moment.';
  }
}

const caseId = new URL(location.href).searchParams.get('case');
if (caseId) void loadCase(caseId);
else void loadWork();
