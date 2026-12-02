import type { Attachment } from '../types';

const TEXT_EXTENSIONS = new Set([
  'txt', 'md', 'markdown', 'json', 'js', 'jsx', 'ts', 'tsx', 'mjs', 'cjs',
  'html', 'htm', 'css', 'scss', 'less', 'xml', 'svg', 'yaml', 'yml', 'toml',
  'ini', 'env', 'sh', 'bash', 'zsh', 'py', 'rb', 'go', 'rs', 'java', 'kt',
  'c', 'cpp', 'h', 'hpp', 'cs', 'php', 'sql', 'csv', 'tsv', 'log', 'gradle',
  'dockerfile', 'gitignore', 'vue', 'svelte', 'astro',
]);

function isTextFile(file: File): boolean {
  if (file.type.startsWith('text/')) return true;
  if (
    file.type === 'application/json' ||
    file.type === 'application/javascript' ||
    file.type === 'application/typescript' ||
    file.type === 'application/xml' ||
    file.type === 'application/x-sh'
  ) {
    return true;
  }
  const ext = file.name.split('.').pop()?.toLowerCase() || '';
  return TEXT_EXTENSIONS.has(ext);
}

function readAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(reader.error || new Error(`Failed to read ${file.name}`));
    reader.readAsDataURL(file);
  });
}

function readAsText(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(reader.error || new Error(`Failed to read ${file.name}`));
    reader.readAsText(file);
  });
}

export async function processSelectedFiles(fileList: FileList | File[]): Promise<Attachment[]> {
  const files = Array.from(fileList);
  const attachments: Attachment[] = [];

  for (const file of files) {
    if (file.size > 15 * 1024 * 1024) {
      throw new Error(`"${file.name}" exceeds the 15 MB per-file limit.`);
    }

    const id = `att-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

    if (file.type.startsWith('image/')) {
      const dataUrl = await readAsDataUrl(file);
      const commaIdx = dataUrl.indexOf(',');
      const base64 = commaIdx >= 0 ? dataUrl.slice(commaIdx + 1) : dataUrl;
      attachments.push({
        id,
        name: file.name,
        mimeType: file.type || 'image/jpeg',
        size: file.size,
        kind: 'image',
        data: base64,
        previewUrl: dataUrl,
      });
    } else if (isTextFile(file)) {
      const text = await readAsText(file);
      attachments.push({
        id,
        name: file.name,
        mimeType: file.type || 'text/plain',
        size: file.size,
        kind: 'text',
        data: text.slice(0, 200_000),
      });
    } else {
      const dataUrl = await readAsDataUrl(file);
      const commaIdx = dataUrl.indexOf(',');
      const base64 = commaIdx >= 0 ? dataUrl.slice(commaIdx + 1) : dataUrl;
      attachments.push({
        id,
        name: file.name,
        mimeType: file.type || 'application/octet-stream',
        size: file.size,
        kind: 'binary',
        data: base64,
      });
    }
  }

  return attachments;
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
