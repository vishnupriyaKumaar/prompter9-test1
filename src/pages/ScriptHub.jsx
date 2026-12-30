import { useEffect } from 'react';
import { Link } from 'react-router-dom';
import { ChevronRight, FileUp, FolderOpen, PenLine } from 'lucide-react';
import { useData } from '../state/app.jsx';
import { listScripts } from '../modules/storage/repo.js';
import Guide from '../components/Guide.jsx';

/** The Script section: three ways in, nothing else. */
export default function ScriptHub() {
  const scripts = useData(listScripts);
  useEffect(() => {
    document.title = 'Script | Prompter9';
  }, []);
  const count = scripts?.length;
  return (
    <main className="mx-auto max-w-2xl px-4 pb-16 pt-6 sm:px-6 sm:pt-10">
      <h1 className="text-[clamp(1.8rem,1.3rem+2vw,2.6rem)] font-bold leading-tight">Script</h1>
      <p className="mt-1 text-lg text-mute">Every powerful moment starts with the right words.</p>
      <ul className="mt-6 space-y-3">
        <Row id="script-add" to="/write" icon={PenLine} title="Add your script" text="Type or paste what you want to say." strong />
        <Row id="script-upload" to="/upload" icon={FileUp} title="Upload" text="PDF, Word or text files." />
        <Row id="script-stored" to="/library" icon={FolderOpen} title="Stored files" text={count === undefined ? 'Your saved scripts, in folders.' : count ? `${count} saved ${count === 1 ? 'script' : 'scripts'}, in folders.` : 'Nothing saved yet.'} />
      </ul>
      <Guide page="script" />
    </main>
  );
}

function Row({ id, to, icon: Icon, title, text, strong }) {
  return (
    <li>
      <Link id={id} to={to} className={`flex items-center gap-4 rounded-3xl border p-4 transition-colors sm:p-5 ${strong ? 'border-transparent bg-violet text-onaccent' : 'border-line bg-panel hover:border-violet/50'}`}>
        <span className={`grid size-13 shrink-0 place-items-center rounded-2xl ${strong ? 'bg-white text-violet' : 'bg-raised text-violet'}`}><Icon size={24} aria-hidden /></span>
        <span className="min-w-0 flex-1">
          <span className="block text-lg font-semibold">{title}</span>
          <span className={`block ${strong ? 'text-white/80' : 'text-mute'}`}>{text}</span>
        </span>
        <ChevronRight size={22} aria-hidden className="shrink-0 opacity-70" />
      </Link>
    </li>
  );
}
