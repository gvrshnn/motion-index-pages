import { contactHref } from '../contact-link.js';
import { bucketName, caseFields, checked, client, ensureAdmin, httpsUrl, media, mediaLinks } from '../data.js';
import { supabaseUrl } from '../config.js';

const login = document.querySelector('#login');
const loginSubmit = login.querySelector('button[type=submit], button:not([type])');
const firstLogin = document.querySelector('#first-login');
let registering = false;
const workspace = document.querySelector('#workspace');
const status = document.querySelector('#status');
const logout = document.querySelector('#logout');
const editor = document.querySelector('#editor');
const projectList = document.querySelector('#projects');
const addCase = document.querySelector('#new');
const remove = document.querySelector('#delete');
const message = document.querySelector('#editor-status');
const progress = document.querySelector('#progress');
const fields = editor.elements;
const reelEditor = document.querySelector('#showreel-editor');
const reelFields = reelEditor.elements;
const reelMessage = document.querySelector('#showreel-status');
const reelProgress = document.querySelector('#showreel-progress');
const reelFieldset = reelEditor.querySelector('fieldset');
const reelTable = () => client.from('portfolio_showreel');
const reelFieldsQuery = 'video_path,video_url,published,revision';
let reel = null;
const aboutEditor = document.querySelector('#about-editor');
const aboutFieldset = aboutEditor.querySelector('fieldset');
const aboutTitle = aboutEditor.elements.title;
const aboutBody = aboutEditor.elements.body;
const aboutStatus = document.querySelector('#about-status');
const aboutTable = () => client.from('portfolio_about');
let aboutRevision = null;
const homeEditor = document.querySelector('#home-editor');
const homeFieldset = homeEditor.querySelector('fieldset');
const homeStatus = document.querySelector('#home-status');
const contactFields = document.querySelector('#home-contact-fields');
const contactTemplate = document.querySelector('#home-contact-template');
const addContact = document.querySelector('#add-contact');
const homeTable = () => client.from('portfolio_home');
const maxContacts = 12;
let homeRevision = null;
const blocksList = document.querySelector('#blocks');
const blockTemplate = document.querySelector('#block-template');
const addBlockButton = document.querySelector('#add-block');
const blockState = new WeakMap();
const maxFileSize = 50 * 1024 * 1024;
const chunkSize = 6 * 1024 * 1024;
const extension = {
  'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp',
  'image/gif': 'gif', 'image/avif': 'avif', 'video/mp4': 'mp4', 'video/webm': 'webm',
};
let projects = [];
let current = null;
let pending = new Map();
let busy = false;

function setBusy(value) {
  busy = value;
  editor.querySelector('fieldset').disabled = value;
  reelFieldset.disabled = value || !reel;
  aboutFieldset.disabled = value || aboutRevision === null;
  homeFieldset.disabled = value || homeRevision === null;
  addCase.disabled = logout.disabled = value;
  for (const button of projectList.querySelectorAll('button')) button.disabled = value;
}

function renderList() {
  projectList.replaceChildren();
  for (const project of projects) {
    const button = document.createElement('button');
    const title = document.createElement('span');
    const state = document.createElement('small');
    button.type = 'button';
    button.disabled = busy;
    button.setAttribute('aria-current', String(current?.id === project.id));
    title.textContent = project.title;
    state.textContent = project.published ? 'На сайте' : 'Черновик';
    button.append(title, state);
    button.onclick = () => openEditor(project);
    projectList.append(document.createElement('li'));
    projectList.lastElementChild.append(button);
  }
  status.textContent = projects.length ? '' : 'Кейсов пока нет.';
}

async function loadProjects() {
  projects = checked(await client.from('portfolio_cases')
    .select(caseFields).order('updated_at', { ascending: false }).order('id'));
  renderList();
}

function openEditor(project = null, focus = true) {
  current = project || { id: crypto.randomUUID() };
  pending = new Map();
  editor.reset();
  editor.hidden = false;
  message.textContent = '';
  document.querySelector('#editor-title').textContent = project ? 'Редактировать кейс' : 'Новый кейс';
  remove.hidden = !project;
  for (const key of ['title', 'category', 'summary', 'description']) fields[key].value = project?.[key] || '';
  fields.videoUrl.value = project?.video_url || '';
  fields.sortOrder.value = project?.sort_order ?? Math.min(999999, Math.max(0, ...projects.map(item => item.sort_order)) + 1);
  blocksList.replaceChildren();
  for (const block of project?.blocks || []) appendBlock(block);
  addBlockButton.disabled = blocksList.childElementCount >= 24;
  const mediaPaths = [project?.cover_path, project?.video_path];
  for (const [index, kind] of ['cover', 'video'].entries()) {
    const section = editor.querySelector('[data-media="' + kind + '"]');
    section.hidden = !mediaPaths[index];
    section.querySelector('a').removeAttribute('href');
  }
  if (mediaPaths.some(Boolean)) {
    void mediaLinks(mediaPaths).then(urls => {
      if (current !== project) return;
      for (const [index, kind] of ['cover', 'video'].entries()) {
        const url = urls.get(mediaPaths[index]);
        if (url) editor.querySelector('[data-media="' + kind + '"] a').href = url;
      }
    }).catch(() => {});
  }
  editor.querySelector('[value=publish]').textContent = project?.published ? 'Сохранить изменения' : 'Опубликовать';
  editor.querySelector('[value=draft]').textContent = project?.published ? 'Снять с публикации' : 'Сохранить черновик';
  renderList();
  if (focus) fields.title.focus();
}

async function initialize() {
  if (!client) {
    status.textContent = 'Для входа подключите проект Supabase.';
    return;
  }
  try {
    const { session } = checked(await client.auth.getSession());
    if (!session) {
      login.hidden = false;
      status.textContent = '';
      return;
    }
    if (!await ensureAdmin()) {
      checked(await client.auth.signOut({ scope: 'local' }));
      login.hidden = false;
      status.textContent = 'У аккаунта нет доступа к админке.';
      return;
    }
    login.hidden = true;
    logout.hidden = workspace.hidden = false;
    await Promise.all([loadProjects(), loadReel(), loadAbout(), loadHome()]);
  } catch (error) {
    status.textContent = error.message || 'Не удалось открыть админку.';
  }
}

function setRegistration(value) {
  registering = value;
  loginSubmit.textContent = value ? 'Создать аккаунт' : 'Войти';
  firstLogin.textContent = value ? 'Уже есть аккаунт' : 'Первый вход';
  login.elements.password.autocomplete = value ? 'new-password' : 'current-password';
  login.elements.password.minLength = value ? 8 : 0;
  login.elements.password.placeholder = value ? 'Минимум 8 символов' : '';
}

firstLogin.onclick = () => {
  setRegistration(!registering);
  status.textContent = registering ? 'Используйте почту, для которой настроен доступ к портфолио.' : '';
};

login.addEventListener('submit', async event => {
  event.preventDefault();
  const values = new FormData(login);
  const credentials = { email: values.get('email').trim(), password: values.get('password') };
  loginSubmit.disabled = firstLogin.disabled = true;
  try {
    if (registering) {
      const result = checked(await client.auth.signUp({
        ...credentials,
        options: { emailRedirectTo: new URL('./', location.href).href },
      }));
      login.elements.password.value = '';
      setRegistration(false);
      if (result.session) await initialize();
      else status.textContent = 'Подтвердите почту по ссылке из письма, затем вернитесь сюда и войдите.';
    } else {
      checked(await client.auth.signInWithPassword(credentials));
      login.reset();
      await initialize();
    }
  } catch (error) {
    status.textContent = error.code === 'email_not_confirmed'
      ? 'Подтвердите почту по ссылке из письма, затем войдите снова.'
      : (registering ? 'Не удалось создать аккаунт. ' + error.message : 'Не удалось войти. Проверьте почту и пароль.');
  } finally {
    loginSubmit.disabled = firstLogin.disabled = false;
  }
});

logout.onclick = async () => {
  try {
    checked(await client.auth.signOut({ scope: 'local' }));
    location.reload();
  } catch {
    status.textContent = 'Не удалось выйти. Попробуйте ещё раз.';
  }
};
addCase.onclick = () => openEditor();

function blockField(block, key) {
  return block.querySelector('[data-block-field="' + key + '"]');
}

function appendBlock(data = {}) {
  const block = blockTemplate.content.firstElementChild.cloneNode(true);
  blockState.set(block, { ...data, key: crypto.randomUUID() });
  blockField(block, 'title').value = data.title || '';
  blockField(block, 'text').value = data.text || '';
  const existing = block.querySelector('[data-existing]');
  if (data.path) {
    existing.hidden = false;
    void mediaLinks([data.path]).then(urls => {
      const url = urls.get(data.path);
      if (url) existing.querySelector('a').href = url;
    }).catch(() => {});
  }
  block.querySelector('[data-remove-block]').onclick = () => {
    block.remove();
    addBlockButton.disabled = false;
  };
  blocksList.append(block);
  addBlockButton.disabled = blocksList.childElementCount >= 24;
  return block;
}

addBlockButton.onclick = () => blockField(appendBlock(), 'title').focus();

async function buildBlocks() {
  const specifications = [...blocksList.children].map(element => {
    const original = blockState.get(element);
    const file = blockField(element, 'file').files[0];
    const title = blockField(element, 'title').value.trim();
    const text = blockField(element, 'text').value.trim();
    const keep = !blockField(element, 'removeMedia').checked;
    if (file) validateFile(file, file.type.split('/')[0]);
    return { original, title, text, file, keep };
  });
  const result = [];
  for (const { original, title, text, file, keep } of specifications) {
    const path = await stageFile(file, original.key) || (keep ? original.path : null) || null;
    const kind = file ? file.type.split('/')[0] : (path ? original.kind : null);
    if (title || text || path) result.push({ title, text, path, kind });
  }
  return result;
}

function recordPaths(record) {
  return [record.cover_path, record.video_path, ...(record.blocks || []).map(block => block.path)].filter(Boolean);
}

function validateFile(file, family) {
  if (!file) return;
  if (!file.type.startsWith(family + '/') || !extension[file.type]) throw new Error('Неподдерживаемый формат файла.');
  if (file.size > maxFileSize) throw new Error('Файл больше 50 МБ. Для видео можно указать прямую HTTPS-ссылку.');
}

async function uploadResumable(file, path, indicator = progress) {
  const { Upload } = await import('https://cdn.jsdelivr.net/npm/tus-js-client@4.3.1/+esm');
  const { session } = checked(await client.auth.getSession());
  if (!session) throw new Error('Сессия истекла. Войдите снова.');
  const host = new URL(supabaseUrl);
  if (host.hostname.endsWith('.supabase.co')) host.hostname = host.hostname.replace('.supabase.co', '.storage.supabase.co');
  indicator.hidden = false;
  indicator.value = 0;
  await new Promise((resolve, reject) => {
    const upload = new Upload(file, {
      endpoint: new URL('/storage/v1/upload/resumable', host).href,
      headers: { authorization: 'Bearer ' + session.access_token },
      metadata: { bucketName, objectName: path, contentType: file.type },
      chunkSize,
      retryDelays: [0, 1000, 3000, 5000],
      removeFingerprintOnSuccess: true,
      onProgress: (sent, total) => { indicator.value = sent / total * 100; },
      onSuccess: resolve,
      onError: reject,
    });
    upload.start();
  });
}

async function uploadMedia(file, path, indicator) {
  if (file.size > chunkSize) await uploadResumable(file, path, indicator);
  else checked(await media.upload(path, file));
}

async function stageFile(file, kind) {
  if (!file) return null;
  const previous = pending.get(kind);
  if (previous?.file === file) return previous.path;
  const path = current.id + '/' + crypto.randomUUID() + '.' + extension[file.type];
  message.textContent = 'Загрузка медиа…';
  await uploadMedia(file, path);
  pending.set(kind, { file, path });
  return path;
}

async function cleanMedia(paths) {
  const unique = [...new Set(paths.filter(Boolean))];
  if (!unique.length) return '';
  try {
    checked(await media.remove(unique));
    return '';
  } catch {
    return ' Файлы предыдущей версии остались в хранилище.';
  }
}

function appendContact(contact = {}) {
  const row = contactTemplate.content.firstElementChild.cloneNode(true);
  row.querySelector('[data-contact-label]').value = contact.label || '';
  row.querySelector('[data-contact-href]').value = contact.href || '';
  row.querySelector('[data-remove-contact]').onclick = () => {
    row.remove();
    addContact.disabled = false;
  };
  contactFields.append(row);
  addContact.disabled = contactFields.childElementCount >= maxContacts;
  return row;
}

addContact.onclick = () => {
  if (contactFields.childElementCount >= maxContacts) return;
  appendContact().querySelector('[data-contact-label]').focus();
};

async function loadHome() {
  try {
    const home = checked(await homeTable().select('headline,contact_intro,contacts,revision').eq('id', 1).single());
    homeEditor.elements.headline.value = home.headline;
    homeEditor.elements.contactIntro.value = home.contact_intro;
    contactFields.replaceChildren();
    addContact.disabled = false;
    for (const contact of home.contacts) appendContact(contact);
    homeRevision = home.revision;
    homeFieldset.disabled = busy;
    homeStatus.textContent = '';
  } catch {
    homeStatus.textContent = 'Не удалось загрузить настройки главной. Обновите страницу.';
  }
}

homeEditor.addEventListener('submit', async event => {
  event.preventDefault();
  if (busy || homeRevision === null) return;
  const headline = homeEditor.elements.headline.value.trim();
  const contactIntro = homeEditor.elements.contactIntro.value.trim();
  const contacts = [];

  if (!headline) {
    homeStatus.textContent = 'Введите заголовок.';
    return;
  }
  for (const row of contactFields.children) {
    const labelField = row.querySelector('[data-contact-label]');
    const hrefField = row.querySelector('[data-contact-href]');
    const label = labelField.value.trim();
    const address = hrefField.value.trim();
    if (!label && !address) continue;
    const href = contactHref(address);
    if (!label || !href) {
      homeStatus.textContent = 'Для каждого контакта укажите подпись и адрес HTTPS, mailto: или tel:.';
      (label ? hrefField : labelField).focus();
      return;
    }
    contacts.push({ label, href });
  }

  setBusy(true);
  homeStatus.textContent = 'Сохранение…';
  try {
    const record = { headline, contact_intro: contactIntro, contacts, revision: homeRevision + 1 };
    const saved = checked(await homeTable().update(record).eq('id', 1)
      .eq('revision', homeRevision).select('revision').maybeSingle());
    if (!saved) {
      const latest = checked(await homeTable().select('revision').eq('id', 1).single());
      homeRevision = latest.revision;
      homeStatus.textContent = 'Главная изменилась в другой вкладке. Ваши правки остались в форме. Нажмите ещё раз, чтобы заменить опубликованную версию.';
      return;
    }
    homeRevision = saved.revision;
    homeStatus.textContent = 'Изменения опубликованы.';
  } catch (error) {
    homeStatus.textContent = error.message || 'Не удалось сохранить главную.';
  } finally {
    setBusy(false);
  }
});

async function loadAbout() {
  try {
    const record = checked(await aboutTable().select('title,body,revision').eq('id', 1).single());
    aboutRevision = record.revision;
    aboutTitle.value = record.title;
    aboutBody.value = record.body;
    aboutFieldset.disabled = busy;
    aboutStatus.textContent = '';
  } catch {
    aboutStatus.textContent = 'Не удалось загрузить About. Обновите страницу.';
  }
}

aboutEditor.addEventListener('submit', async event => {
  event.preventDefault();
  if (busy || aboutRevision === null) return;
  const title = aboutTitle.value.trim();
  const body = aboutBody.value.trim();
  if (!title || !body) {
    aboutStatus.textContent = 'Введите название и текст раздела About.';
    return;
  }

  setBusy(true);
  aboutStatus.textContent = 'Сохранение…';
  try {
    const saved = checked(await aboutTable().update({ title, body, revision: aboutRevision + 1 })
      .eq('id', 1).eq('revision', aboutRevision).select('revision').maybeSingle());
    if (!saved) {
      const latest = checked(await aboutTable().select('revision').eq('id', 1).single());
      aboutRevision = latest.revision;
      aboutStatus.textContent = 'About изменился в другой вкладке. Ваши правки остались в форме. Нажмите ещё раз, чтобы заменить опубликованную версию.';
      return;
    }
    aboutRevision = saved.revision;
    aboutTitle.value = title;
    aboutBody.value = body;
    aboutStatus.textContent = 'Изменения опубликованы.';
  } catch (error) {
    aboutStatus.textContent = error.message || 'Не удалось сохранить About.';
  } finally {
    setBusy(false);
  }
});

function renderReel(record) {
  reel = record;
  reelEditor.reset();
  reelFields.videoUrl.value = record.video_url || '';
  reelFields.published.checked = record.published;
  reelEditor.querySelector('[data-current-video]').hidden = !record.video_path;
}

async function loadReel() {
  try {
    renderReel(checked(await reelTable().select(reelFieldsQuery).eq('id', 1).single()));
    reelFieldset.disabled = busy;
    reelMessage.textContent = '';
  } catch {
    reelMessage.textContent = 'Не удалось загрузить настройки шоурила. Обновите страницу.';
  }
}

reelEditor.addEventListener('submit', async event => {
  event.preventDefault();
  if (busy || !reel) return;
  const previous = reel;
  const video = reelFields.video.files[0];
  const rawUrl = reelFields.videoUrl.value.trim();
  const url = httpsUrl(rawUrl);
  const published = reelFields.published.checked;
  const uploaded = [];
  setBusy(true);
  try {
    if (rawUrl && !url) throw new Error('Введите корректную HTTPS-ссылку на видео.');
    if (video && url && url !== previous.video_url) throw new Error('Выберите файл видео или укажите ссылку.');
    if (published && !video && !url && !previous.video_path) throw new Error('Добавьте видео для публикации.');
    validateFile(video, 'video');
    if (video) {
      const path = 'showreel/' + crypto.randomUUID() + '.' + extension[video.type];
      uploaded.push(path);
      reelMessage.textContent = 'Загрузка медиа…';
      await uploadMedia(video, path, reelProgress);
    }
    const record = {
      video_path: uploaded[0] || (url ? null : previous.video_path),
      video_url: video ? null : url || null,
      published,
      revision: previous.revision + 1,
    };
    const saved = checked(await reelTable().update(record).eq('id', 1)
      .eq('revision', previous.revision).select(reelFieldsQuery).maybeSingle());
    if (!saved) {
      await loadReel();
      throw new Error('Шоурил изменился в другой вкладке. Загружена актуальная версия.');
    }
    renderReel(saved);
    const detached = previous.video_path === saved.video_path ? [] : [previous.video_path];
    reelMessage.textContent = (published ? 'Шоурил опубликован.' : 'Настройки сохранены. Шоурил скрыт.')
      + await cleanMedia(detached);
  } catch (error) {
    await cleanMedia(uploaded);
    reelMessage.textContent = error.message || 'Не удалось сохранить шоурил.';
  } finally {
    reelProgress.hidden = true;
    setBusy(false);
  }
});

editor.addEventListener('submit', async event => {
  event.preventDefault();
  if (busy) return;
  const published = event.submitter?.value !== 'draft';
  const original = current;
  setBusy(true);
  try {
    const title = fields.title.value.trim();
    const coverFile = fields.cover.files[0];
    const videoFile = fields.video.files[0];
    const requestedUrl = fields.videoUrl.value.trim();
    const videoUrl = httpsUrl(requestedUrl);
    if (!title) throw new Error('Укажите название кейса.');
    if (requestedUrl && !videoUrl) throw new Error('Введите корректную HTTPS-ссылку на видео.');
    if (videoFile && videoUrl) throw new Error('Выберите файл видео или укажите ссылку.');
    validateFile(coverFile, 'image');
    validateFile(videoFile, 'video');
    const coverPath = await stageFile(coverFile, 'cover') || (fields.removeCover.checked ? null : original.cover_path);
    const videoPath = await stageFile(videoFile, 'video') || (fields.removeVideo.checked || videoUrl ? null : original.video_path);
    const record = {
      id: original.id,
      title,
      category: fields.category.value.trim(),
      summary: fields.summary.value.trim(),
      description: fields.description.value.trim(),
      cover_path: coverPath || null,
      video_path: videoPath || null,
      video_url: videoUrl || null,
      sort_order: Number(fields.sortOrder.value),
      blocks: await buildBlocks(),
      published,
    };
    message.textContent = 'Сохранение…';
    const cases = client.from('portfolio_cases');
    const update = original.revision
      ? cases.update(record).eq('id', original.id).eq('revision', original.revision)
      : cases.insert(record);
    const saved = checked(await update.select(caseFields).maybeSingle());
    if (!saved) throw new Error('Кейс изменился в другой вкладке. Обновите страницу.');
    const paths = [...recordPaths(original), ...[...pending.values()].map(item => item.path)];
    projects = [saved, ...projects.filter(project => project.id !== saved.id)];
    openEditor(saved, false);
    const retained = new Set(recordPaths(saved));
    const warning = await cleanMedia(paths.filter(path => !retained.has(path)));
    message.textContent = (published ? 'Кейс опубликован.' : 'Черновик сохранён.') + warning;
  } catch (error) {
    message.textContent = error.message || 'Не удалось сохранить кейс.';
  } finally {
    progress.hidden = true;
    setBusy(false);
  }
});

remove.onclick = async () => {
  if (busy || !current?.revision || !confirm('Удалить кейс «' + current.title + '»?')) return;
  const project = current;
  setBusy(true);
  try {
    const removed = checked(await client.from('portfolio_cases').delete()
      .eq('id', project.id).eq('revision', project.revision).select('id').maybeSingle());
    if (!removed) throw new Error('Кейс уже изменён или удалён. Обновите страницу.');
    const warning = await cleanMedia([...recordPaths(project), ...[...pending.values()].map(item => item.path)]);
    projects = projects.filter(item => item.id !== project.id);
    current = null;
    pending.clear();
    editor.hidden = true;
    renderList();
    status.textContent = 'Кейс удалён.' + warning;
    addCase.focus();
  } catch (error) {
    message.textContent = error.message || 'Не удалось удалить кейс.';
  } finally {
    setBusy(false);
  }
};

void initialize();
