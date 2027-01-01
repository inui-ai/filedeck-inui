import { useState } from 'react';
import { getLanguage, setLanguage, type AppLanguage } from '../../shared/i18n';

const LANGUAGE_KEY = 'filedeck.language';

function updateDocumentLanguage(language: AppLanguage): void {
  document.documentElement.lang = language;
  document.title = language === 'en'
    ? 'FileDeck — File Manager & Google Drive'
    : 'FileDeck — Pengelola File & Google Drive';
}

export function initializeLanguage(): void {
  let language: AppLanguage = 'id';
  try {
    if (window.localStorage.getItem(LANGUAGE_KEY) === 'en') language = 'en';
  } catch {
    // Use Indonesian when storage is unavailable.
  }
  setLanguage(language);
  updateDocumentLanguage(language);
  void window.filedeck?.setLanguage(language);
}

export function useLanguage() {
  const [language, updateLanguage] = useState(getLanguage);
  const toggleLanguage = () => {
    const next = getLanguage() === 'id' ? 'en' : 'id';
    setLanguage(next);
    updateDocumentLanguage(next);
    try { window.localStorage.setItem(LANGUAGE_KEY, next); } catch { /* Storage unavailable. */ }
    void window.filedeck?.setLanguage(next);
    updateLanguage(next);
  };
  return { language, toggleLanguage };
}
