import { supabaseUrl, supabasePublishableKey } from './config.js';

export const client = window.supabase?.createClient(supabaseUrl, supabasePublishableKey);
export const bucketName = 'case-media';
export const media = client?.storage.from(bucketName);

export function checked({ data, error }) {
  if (error) throw error;
  return data;
}

export function httpsUrl(value) {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && !url.username && !url.password ? url.href : '';
  } catch {
    return '';
  }
}

export function make(parent, tag, content = '', className = '') {
  const element = document.createElement(tag);
  element.textContent = content;
  element.className = className;
  parent.append(element);
  return element;
}

export function categories(value) {
  return [...new Set(value.split(',').map(item => item.trim()).filter(Boolean))];
}

export async function mediaLinks(paths) {
  const unique = [...new Set(paths.filter(Boolean))];
  if (!unique.length) return new Map();
  const links = checked(await media.createSignedUrls(unique, 3600));
  return new Map(links.filter(item => item.signedUrl).map(item => [item.path, item.signedUrl]));
}

export async function ensureAdmin() {
  return checked(await client.rpc('is_portfolio_admin')) === true;
}

export const caseFields = 'id,title,category,summary,description,cover_path,video_path,video_url,blocks,sort_order,published,revision';
