import type { PreviewCategory } from '../types/s3';

const EXT_TO_LANG: Record<string, string> = {
  js: 'javascript',
  mjs: 'javascript',
  cjs: 'javascript',
  jsx: 'javascript',
  ts: 'typescript',
  mts: 'typescript',
  cts: 'typescript',
  tsx: 'typescript',
  json: 'json',
  jsonc: 'json',
  jsonl: 'json',
  geojson: 'json',
  yaml: 'yaml',
  yml: 'yaml',
  xml: 'xml',
  svg: 'xml',
  xhtml: 'html',
  html: 'html',
  htm: 'html',
  css: 'css',
  scss: 'scss',
  less: 'less',
  md: 'markdown',
  markdown: 'markdown',
  mdx: 'markdown',
  sql: 'sql',
  py: 'python',
  rb: 'ruby',
  php: 'php',
  go: 'go',
  rs: 'rust',
  java: 'java',
  kt: 'kotlin',
  swift: 'swift',
  c: 'c',
  h: 'c',
  cpp: 'cpp',
  cc: 'cpp',
  hpp: 'cpp',
  cs: 'csharp',
  sh: 'shell',
  bash: 'shell',
  zsh: 'shell',
  ps1: 'powershell',
  bat: 'bat',
  dockerfile: 'dockerfile',
  ini: 'ini',
  conf: 'ini',
  cfg: 'ini',
  toml: 'ini',
  env: 'ini',
  properties: 'ini',
  csv: 'plaintext',
  tsv: 'plaintext',
  log: 'plaintext',
  txt: 'plaintext',
  text: 'plaintext',
  graphql: 'graphql',
  gql: 'graphql',
  tf: 'hcl',
  hcl: 'hcl',
};

const IMAGE_EXTS = new Set(['png', 'jpg', 'jpeg', 'gif', 'webp', 'bmp', 'ico', 'avif', 'svg']);
const AUDIO_EXTS = new Set(['mp3', 'wav', 'ogg', 'flac', 'm4a', 'aac', 'webm']);
const VIDEO_EXTS = new Set(['mp4', 'webm', 'mov', 'ogv', 'm4v']);
const PDF_EXTS = new Set(['pdf']);
const MARKDOWN_EXTS = new Set(['md', 'markdown', 'mdx']);
const BINARY_EXTS = new Set([
  'zip', 'tar', 'gz', 'tgz', 'bz2', 'xz', '7z', 'rar',
  'exe', 'dll', 'so', 'dylib', 'bin', 'iso', 'dmg',
  'parquet', 'avro', 'orc', 'arrow', 'feather',
  'doc', 'docx', 'xls', 'xlsx', 'ppt', 'pptx', 'odt', 'ods',
  'woff', 'woff2', 'ttf', 'otf', 'eot',
  'db', 'sqlite', 'sqlite3', 'pkl', 'pickle', 'pt', 'pth', 'onnx', 'safetensors',
  'wasm', 'class', 'jar', 'pyc',
]);

export function getFileName(key: string): string {
  const clean = key.endsWith('/') ? key.slice(0, -1) : key;
  const idx = clean.lastIndexOf('/');
  return idx >= 0 ? clean.slice(idx + 1) : clean;
}

export function getExtension(filename: string): string {
  const lower = filename.toLowerCase();
  if (lower === 'dockerfile' || lower.endsWith('.dockerfile')) return 'dockerfile';
  if (lower === '.env' || lower.startsWith('.env.')) return 'env';
  if (lower === '.gitignore' || lower === '.dockerignore' || lower === 'makefile') return 'txt';
  const dot = lower.lastIndexOf('.');
  if (dot < 0 || dot === lower.length - 1) return '';
  return lower.slice(dot + 1);
}

export function detectLanguage(filename: string, contentType?: string): string {
  const ext = getExtension(filename);
  if (ext && EXT_TO_LANG[ext]) return EXT_TO_LANG[ext];

  const ct = (contentType || '').toLowerCase();
  if (ct.includes('json')) return 'json';
  if (ct.includes('yaml')) return 'yaml';
  if (ct.includes('xml')) return 'xml';
  if (ct.includes('html')) return 'html';
  if (ct.includes('css')) return 'css';
  if (ct.includes('javascript')) return 'javascript';
  if (ct.includes('typescript')) return 'typescript';
  if (ct.includes('markdown')) return 'markdown';
  if (ct.includes('sql')) return 'sql';
  if (ct.includes('csv') || ct.startsWith('text/')) return 'plaintext';
  return 'plaintext';
}

export function detectPreviewCategory(filename: string, contentType?: string): PreviewCategory {
  const ext = getExtension(filename);
  const ct = (contentType || '').toLowerCase().split(';')[0].trim();

  if (MARKDOWN_EXTS.has(ext) || ct === 'text/markdown') return 'markdown';
  if (PDF_EXTS.has(ext) || ct === 'application/pdf') return 'pdf';
  if (ext === 'svg' || ct === 'image/svg+xml') return 'image';
  if (IMAGE_EXTS.has(ext) || ct.startsWith('image/')) return 'image';
  if (VIDEO_EXTS.has(ext) || ct.startsWith('video/')) return 'video';
  if (AUDIO_EXTS.has(ext) || ct.startsWith('audio/')) return 'audio';
  if (BINARY_EXTS.has(ext)) return 'binary';
  if (ext && EXT_TO_LANG[ext]) return 'code';
  if (
    ct.startsWith('text/') ||
    ct.includes('json') ||
    ct.includes('xml') ||
    ct.includes('yaml') ||
    ct.includes('javascript') ||
    ct.includes('ecmascript') ||
    ct === 'application/x-sh' ||
    ct === 'application/sql' ||
    ct === 'application/toml'
  ) {
    return 'code';
  }
  if (ext === '') return 'code'; // e.g., LICENSE, README, config files without ext
  return 'binary';
}

export function guessContentType(filename: string): string {
  const ext = getExtension(filename);
  const map: Record<string, string> = {
    json: 'application/json',
    yaml: 'application/yaml',
    yml: 'application/yaml',
    xml: 'application/xml',
    svg: 'image/svg+xml',
    html: 'text/html',
    htm: 'text/html',
    css: 'text/css',
    js: 'text/javascript',
    mjs: 'text/javascript',
    ts: 'text/typescript',
    tsx: 'text/typescript',
    jsx: 'text/javascript',
    md: 'text/markdown',
    markdown: 'text/markdown',
    csv: 'text/csv',
    tsv: 'text/tab-separated-values',
    txt: 'text/plain',
    log: 'text/plain',
    sql: 'application/sql',
    sh: 'application/x-sh',
    py: 'text/x-python',
    go: 'text/x-go',
    rs: 'text/x-rust',
    toml: 'application/toml',
    ini: 'text/plain',
    env: 'text/plain',
    pdf: 'application/pdf',
    png: 'image/png',
    jpg: 'image/jpeg',
    jpeg: 'image/jpeg',
    gif: 'image/gif',
    webp: 'image/webp',
    mp4: 'video/mp4',
    webm: 'video/webm',
    mp3: 'audio/mpeg',
    wav: 'audio/wav',
    ogg: 'audio/ogg',
  };
  return map[ext] || 'application/octet-stream';
}

export function formatBytes(bytes?: number): string {
  if (bytes === undefined || bytes === null || Number.isNaN(bytes)) return '—';
  if (bytes === 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  const i = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  const val = bytes / Math.pow(1024, i);
  return `${val < 10 && i > 0 ? val.toFixed(1) : Math.round(val)} ${units[i]}`;
}

export function formatRelativeTime(timestamp?: number): string {
  if (!timestamp) return '—';
  const diff = Date.now() - timestamp;
  const sec = Math.floor(diff / 1000);
  if (sec < 60) return 'just now';
  const min = Math.floor(sec / 60);
  if (min < 60) return `${min}m ago`;
  const hr = Math.floor(min / 60);
  if (hr < 24) return `${hr}h ago`;
  const day = Math.floor(hr / 24);
  if (day < 30) return `${day}d ago`;
  return new Date(timestamp).toLocaleDateString();
}

export function isLikelyBinaryBuffer(bytes: Uint8Array): boolean {
  const sampleLen = Math.min(bytes.length, 4096);
  let nullCount = 0;
  for (let i = 0; i < sampleLen; i++) {
    if (bytes[i] === 0) nullCount++;
  }
  return nullCount > 0;
}

export function getParentPrefix(key: string): string {
  const clean = key.endsWith('/') ? key.slice(0, -1) : key;
  const idx = clean.lastIndexOf('/');
  return idx >= 0 ? clean.slice(0, idx + 1) : '';
}

export function joinPrefix(prefix: string, name: string): string {
  const cleanPrefix = prefix ? (prefix.endsWith('/') ? prefix : `${prefix}/`) : '';
  const cleanName = name.replace(/^\/+/, '');
  return `${cleanPrefix}${cleanName}`;
}
