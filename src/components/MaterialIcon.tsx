import { fileIconName, folderIconName } from '../../shared/fileIcons';
import type { FileEntry } from '../../shared/types';

const icons = import.meta.glob<string>('../assets/file-icons/*.svg', {
  eager: true, query: '?url', import: 'default',
});

export function MaterialIcon({ name, size = 22 }: { name: string; size?: number }) {
  const url = icons[`../assets/file-icons/${name}.svg`] ?? icons['../assets/file-icons/file.svg'];
  return <img className="material-file-icon" src={url} width={size} height={size} alt="" aria-hidden="true" />;
}

export function EntryIcon({ entry }: { entry: FileEntry }) {
  return <span className="entry-material-icon"><MaterialIcon name={fileIconName(entry)} /></span>;
}

export function FolderNameIcon({ name, size = 18 }: { name: string; size?: number }) {
  return <MaterialIcon name={folderIconName(name)} size={size} />;
}
