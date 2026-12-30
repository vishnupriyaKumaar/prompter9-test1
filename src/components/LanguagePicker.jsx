import { Languages } from 'lucide-react';
import { useApp } from '../state/app.jsx';
import { APP_LANGUAGES, VOICE_FOR } from '../i18n/translate.js';

/** The app's language, and the same language for listening. */
export function useAppLanguage() {
  const { settings, updateSettings } = useApp();
  return [settings.appLang, (lang) => {
    updateSettings('appLang', lang);
    updateSettings('voice', { lang: VOICE_FOR[lang] });
  }];
}

export default function LanguagePicker({ className = '' }) {
  const [lang, setLang] = useAppLanguage();
  return (
    <label className={`relative flex h-10 items-center gap-1.5 rounded-lg border border-line bg-raised/90 pl-2.5 pr-1 text-sm ${className}`}>
      <Languages size={17} className="shrink-0 text-lilac" aria-hidden />
      <span className="sr-only">App language</span>
      <select translate="no" value={lang} onChange={(e) => setLang(e.target.value)} className="h-full bg-transparent pr-1 font-medium">
        {APP_LANGUAGES.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
      </select>
    </label>
  );
}
