import { t } from '../../shared/i18n';
import React, { useEffect, useRef, useState } from 'react';
import { Cloud, Folder, HardDrive, Search, X } from 'lucide-react';
import { formatBytes, middleTruncate } from '../../shared/format';
import type { FileEntry } from '../../shared/types';
import { useDialogBehavior } from '../hooks/useDialogBehavior';

interface SearchPaletteProps {
  onSelectResult: (entry: FileEntry) => void;
  onClose: () => void;
}

export const SearchPalette: React.FC<SearchPaletteProps> = ({ onSelectResult, onClose }) => {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<FileEntry[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [activeIndex, setActiveIndex] = useState(0);
  const itemRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const dialogRef = useDialogBehavior<HTMLDivElement>(onClose);

  useEffect(() => {
    const trimmed = query.trim();
    if (!trimmed) {
      setResults([]);
      setError(null);
      setLoading(false);
      return;
    }
    let cancelled = false;
    const timer = setTimeout(async () => {
      if (!window.filedeck) return;
      setLoading(true);
      setError(null);
      try {
        const items = await window.filedeck.searchFiles(trimmed);
        if (!cancelled) {
          setResults(items);
          setActiveIndex(0);
        }
      } catch {
        if (!cancelled) {
          setResults([]);
          setError(t("Gagal mencari file. Coba lagi."));
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }, 180);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [query]);

  useEffect(() => {
    itemRefs.current[activeIndex]?.scrollIntoView({ block: 'nearest' });
  }, [activeIndex]);

  const choose = (item: FileEntry | undefined) => {
    if (!item) return;
    onSelectResult(item);
    onClose();
  };

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={t("Pencarian file cepat")}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div ref={dialogRef} tabIndex={-1} className="modal-card" style={{ padding: '16px', gap: '12px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <Search size={16} strokeWidth={1.5} style={{ color: 'var(--text-muted)' }} />
          <input
            data-autofocus
            className="input"
            style={{ flex: 1, border: 'none', background: 'transparent', padding: '0 4px' }}
            placeholder={t("Ketik nama file atau folder di komputer...")}
            value={query}
            role="combobox"
            aria-expanded={results.length > 0}
            aria-controls="search-results"
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'ArrowDown') {
                e.preventDefault();
                setActiveIndex((i) => Math.min(Math.max(results.length - 1, 0), i + 1));
              } else if (e.key === 'ArrowUp') {
                e.preventDefault();
                setActiveIndex((i) => Math.max(0, i - 1));
              } else if (e.key === 'Enter') {
                e.preventDefault();
                choose(results[activeIndex]);
              }
            }}
          />
          <button type="button" className="icon-btn" onClick={onClose} aria-label={t("Tutup pencarian")}>
            <X size={16} strokeWidth={1.5} />
          </button>
        </div>

        <div
          id="search-results"
          role="listbox"
          style={{ borderTop: '1px solid var(--line)', paddingTop: '8px', maxHeight: '360px', overflowY: 'auto' }}
        >
          {error ? (
            <div className="meta" role="alert" style={{ padding: '12px' }}>{error}</div>
          ) : loading ? (
            <div className="meta" style={{ padding: '12px' }}>{t("Mencari di folder terdaftar...")}</div>
          ) : query.trim() && results.length === 0 ? (
            <div className="meta" style={{ padding: '12px' }}>
              {t`Tidak ditemukan file dengan kata kunci “${query}”.`}
            </div>
          ) : (
            results.map((item, idx) => (
              <button
                key={item.id}
                ref={(el) => {
                  itemRefs.current[idx] = el;
                }}
                type="button"
                role="option"
                aria-selected={idx === activeIndex}
                className={`nav-item${idx === activeIndex ? ' active' : ''}`}
                style={{ width: '100%', height: '46px', padding: '0 10px' }}
                onMouseEnter={() => setActiveIndex(idx)}
                onClick={() => choose(item)}
              >
                <span className="nav-item-left" style={{ gap: '10px' }}>
                  {item.isDirectory ? (
                    <Folder size={16} strokeWidth={1.5} />
                  ) : item.source === 'gdrive' ? (
                    <Cloud size={16} strokeWidth={1.5} />
                  ) : (
                    <HardDrive size={16} strokeWidth={1.5} />
                  )}
                  <span style={{ display: 'flex', flexDirection: 'column', minWidth: 0 }}>
                    <span style={{ color: 'var(--text-strong)', fontWeight: 500 }}>
                      {middleTruncate(item.name, 42)}
                    </span>
                    <span className="meta mono" style={{ fontSize: '12px' }}>
                      {item.parentId}
                    </span>
                  </span>
                </span>
                <span className="meta num">
                  {item.isDirectory ? 'Folder' : formatBytes(item.size)}
                </span>
              </button>
            ))
          )}
        </div>

        <div className="meta" style={{ display: 'flex', gap: '12px', paddingTop: '2px' }}>
          <span><kbd>↑</kbd> <kbd>↓</kbd> {t('pilih')}</span>
          <span><kbd>Enter</kbd> {t('buka')}</span>
          <span><kbd>Esc</kbd> {t('tutup')}</span>
        </div>
      </div>
    </div>
  );
};
