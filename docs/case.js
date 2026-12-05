import { reveal, revealOnScroll } from './motion.js';
import { categories, caseFields, checked, client, httpsUrl, make, mediaLinks } from './data.js';

const status = document.querySelector('[role=status]');

function renderMedia(wrapper, source, kind, label, poster = '') {
  if (!source) return;
  if (kind === 'video') {
    const player = make(wrapper, 'video');
    player.controls = true;
    player.playsInline = true;
    player.preload = 'none';
    player.setAttribute('aria-label', label);
    if (poster) player.poster = poster;
    player.src = source;
  } else {
    const image = make(wrapper, 'img', '', 'case-hero');
    image.alt = label;
    image.src = source;
  }
}

async function loadCase() {
  const id = new URL(location.href).searchParams.get('id') || '';
  if (!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(id)) {
    status.textContent = 'Кейс не найден.';
    return;
  }
  try {
    const project = checked(await client.from('portfolio_cases')
      .select(caseFields).eq('id', id).eq('published', true).maybeSingle());
    if (!project) {
      status.textContent = 'Кейс не найден.';
      return;
    }

    document.querySelector('.heading').hidden = false;
    document.querySelector('h1').textContent = project.title;
    document.querySelector('.category').textContent = categories(project.category).join(' / ');
    const description = document.querySelector('.summary');
    description.textContent = project.description || project.summary;
    description.hidden = !description.textContent;
    document.title = project.title + ' — German Vershinin';
    reveal(document.querySelector('h1'), { heading: true });
    if (!description.hidden) reveal(description, { delay: 100 });

    const paths = [project.cover_path, project.video_path, ...project.blocks.map(block => block.path)];
    const urls = await mediaLinks(paths).catch(() => new Map());
    const cover = urls.get(project.cover_path);
    const video = urls.get(project.video_path) || httpsUrl(project.video_url);
    const hero = document.querySelector('.hero');
    renderMedia(hero, video || cover, video ? 'video' : 'image', project.title, cover);
    if (hero.childElementCount) revealOnScroll(hero);
    for (const entry of project.blocks) {
      const section = make(document.querySelector('.case-blocks'), 'section');
      make(section, 'h2', entry.title);
      const content = make(section, 'div');
      if (entry.text) make(content, 'p', entry.text, 'copy');
      renderMedia(content, urls.get(entry.path), entry.kind, entry.title);
      revealOnScroll(section);
    }
    status.textContent = paths.some(path => path && !urls.has(path)) ? 'Часть медиа сейчас недоступна.' : '';
  } catch {
    status.textContent = 'Не удалось загрузить кейс. Обновите страницу, чтобы повторить.';
  }
}

void loadCase();
