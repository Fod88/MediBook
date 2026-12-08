import { createContext, useContext, useEffect, useState } from 'react';
import ar from '../locales/ar';
import en from '../locales/en';
import { storage } from '../utils/storage';

const dictionaries = { ar, en };

const LanguageContext = createContext(null);

export function LanguageProvider({ children }) {
  const [lang, setLang] = useState(() => storage.getLanguage());
  const dir = lang === 'ar' ? 'rtl' : 'ltr';

  useEffect(() => {
    storage.setLanguage(lang);
    document.documentElement.lang = lang;
    document.documentElement.dir = dir;
  }, [lang, dir]);

  const toggleLanguage = () => {
    setLang((prev) => (prev === 'ar' ? 'en' : 'ar'));
  };

  const t = (path, vars = {}) => {
    const parts = path.split('.');
    let current = dictionaries[lang];
    for (const part of parts) {
      if (current && typeof current === 'object' && part in current) {
        current = current[part];
      } else {
        return path;
      }
    }
    if (typeof current === 'string') {
      return Object.entries(vars).reduce(
        (acc, [k, v]) => acc.replace(`{${k}}`, String(v)),
        current
      );
    }
    return current;
  };

  return (
    <LanguageContext.Provider value={{ lang, dir, isRtl: dir === 'rtl', setLang, toggleLanguage, t }}>
      {children}
    </LanguageContext.Provider>
  );
}

export function useLanguage() {
  const ctx = useContext(LanguageContext);
  if (!ctx) throw new Error('useLanguage must be used within LanguageProvider');
  return ctx;
}
