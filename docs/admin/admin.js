import { bucketName, caseFields, checked, client, ensureAdmin, httpsUrl, media, mediaLinks } from '../data.js';
import { supabaseUrl } from '../config.js';

const login = document.querySelector('#login');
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
  const id = current.id;
  pending = new Map();
  editor.reset();
  editor.hidden = false;
  message.textContent = '';
  document.querySelector('#editor-title').textContent = project ? 'Редактировать кейс' : 'Новый кейс';
  remove.hidden = !project;
  for (const key of ['title', 'category', 'summary', 'description']) fields[key].value = project?.[key] || '';
  fields.videoUrl.value = project?.video_url || '';
  const mediaPaths = [project?.cover_path, project?.video_path];
  for (const [index, kind] of ['cover', 'video'].entries()) {
    const section = editor.querySelector('[data-media="' + kind + '"]');
    section.hidden = !mediaPaths[index];
    section.querySelector('a').removeAttribute('href');
  }
  if (mediaPaths.some(Boolean)) {
    void mediaLinks(mediaPaths).then(urls => {
      if (current?.id !== id) return;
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
    await loadProjects();
  } catch (error) {
    status.textContent = error.message || 'Не удалось открыть админку.';
  }
}

login.addEventListener('submit', async event => {
  event.preventDefault();
  const values = new FormData(login);
  const submit = login.querySelector('button');
  submit.disabled = true;
  try {
    checked(await client.auth.signInWithPassword({ email: values.get('email').trim(), password: values.get('password') }));
    login.reset();
    await initialize();
  } catch {
    status.textContent = 'Не удалось войти. Проверьте почту и пароль.';
  } finally {
    submit.disabled = false;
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

function validateFile(file, family) {
  if (!file) return;
  if (!file.type.startsWith(family + '/') || !extension[file.type]) throw new Error('Неподдерживаемый формат файла.');
  if (file.size > maxFileSize) throw new Error('Файл больше 50 МБ. Для видео можно указать прямую HTTPS-ссылку.');
}

async function uploadResumable(file, path) {
  const { Upload } = await import('https://cdn.jsdelivr.net/npm/tus-js-client@4.3.1/+esm');
  const { session } = checked(await client.auth.getSession());
  if (!session) throw new Error('Сессия истекла. Войдите снова.');
  const host = new URL(supabaseUrl);
  if (host.hostname.endsWith('.supabase.co')) host.hostname = host.hostname.replace('.supabase.co', '.storage.supabase.co');
  progress.hidden = false;
  progress.value = 0;
  await new Promise((resolve, reject) => {
    const upload = new Upload(file, {
      endpoint: new URL('/storage/v1/upload/resumable', host).href,
      headers: { authorization: 'Bearer ' + session.access_token },
      metadata: { bucketName, objectName: path, contentType: file.type },
      chunkSize,
      retryDelays: [0, 1000, 3000, 5000],
      removeFingerprintOnSuccess: true,
      onProgress: (sent, total) => { progress.value = sent / total * 100; },
      onSuccess: resolve,
      onError: reject,
    });
    upload.start();
  });
}

async function stageFile(file, kind) {
  if (!file) return null;
  const previous = pending.get(kind);
  if (previous?.file === file) return previous.path;
  const path = current.id + '/' + crypto.randomUUID() + '.' + extension[file.type];
  message.textContent = kind === 'cover' ? 'Загрузка обложки…' : 'Загрузка видео…';
  if (file.size > chunkSize) await uploadResumable(file, path);
  else checked(await media.upload(path, file));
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
      published,
    };
    message.textContent = 'Сохранение…';
    const cases = client.from('portfolio_cases');
    const update = original.revision
      ? cases.update(record).eq('id', original.id).eq('revision', original.revision)
      : cases.insert(record);
    const saved = checked(await update.select(caseFields).maybeSingle());
    if (!saved) throw new Error('Кейс изменился в другой вкладке. Обновите страницу.');
    const paths = [original.cover_path, original.video_path, ...[...pending.values()].map(item => item.path)];
    projects = [saved, ...projects.filter(project => project.id !== saved.id)];
    openEditor(saved, false);
    const warning = await cleanMedia(paths.filter(path => path !== saved.cover_path && path !== saved.video_path));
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
    const warning = await cleanMedia([project.cover_path, project.video_path, ...[...pending.values()].map(item => item.path)]);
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
