import type { FileEntry } from './types';

const EXTENSIONS: Record<string, string> = Object.fromEntries(
  Object.entries({
    pdf: 'pdf', word: 'doc docx odt rtf', table: 'xls xlsx ods csv tsv',
    powerpoint: 'ppt pptx odp', document: 'txt log', markdown: 'md markdown',
    image: 'jpg jpeg png gif webp svg bmp heic tiff ico', video: 'mp4 mov mkv avi webm',
    audio: 'mp3 wav flac aac m4a ogg', zip: 'zip rar 7z tar gz bz2 xz iso',
    exe: 'exe msi msix appx dmg pkg deb', typescript: 'ts', react: 'tsx jsx',
    javascript: 'js mjs cjs', python: 'py', java: 'java', c: 'c h', cpp: 'cpp cc cxx hpp',
    csharp: 'cs', go: 'go', rust: 'rs', json: 'json jsonc', yaml: 'yaml yml',
    html: 'html htm', css: 'css scss sass less', xml: 'xml', powershell: 'ps1 psm1',
    database: 'sql db sqlite sqlite3', figma: 'fig', blender: 'blend',
    'adobe-photoshop': 'psd', 'adobe-illustrator': 'ai',
  }).flatMap(([icon, extensions]) => extensions.split(' ').map((ext) => [ext, icon])),
);

const FOLDERS: Record<string, string> = {
  desktop: 'folder-desktop', documents: 'folder-docs', document: 'folder-docs',
  dokumen: 'folder-docs', docs: 'folder-docs', downloads: 'folder-download',
  download: 'folder-download', pictures: 'folder-images', images: 'folder-images',
  gambar: 'folder-images', media: 'folder-images', photos: 'folder-images',
  archive: 'folder-archive', arsip: 'folder-archive', audio: 'folder-audio',
  music: 'folder-audio', musik: 'folder-audio', video: 'folder-video', videos: 'folder-video',
  src: 'folder-src', source: 'folder-src', config: 'folder-config',
  database: 'folder-database', home: 'folder-home',
};

export function folderIconName(name: string): string {
  return FOLDERS[name.trim().toLowerCase()] ?? 'folder';
}

export function fileIconName(entry: Pick<FileEntry, 'name' | 'extension' | 'isDirectory' | 'mimeType'>): string {
  if (entry.isDirectory) return folderIconName(entry.name);
  const name = entry.name.toLowerCase();
  if (name === 'dockerfile' || name === 'compose.yaml' || name === 'docker-compose.yml') return 'docker';
  if (name === '.gitignore' || name === '.gitattributes' || name === '.gitmodules') return 'git';
  const mimeIcons: Record<string, string> = {
    'application/vnd.google-apps.document': 'word',
    'application/vnd.google-apps.spreadsheet': 'table',
    'application/vnd.google-apps.presentation': 'powerpoint',
  };
  return EXTENSIONS[entry.extension.toLowerCase()] ?? mimeIcons[entry.mimeType ?? ''] ?? 'file';
}
