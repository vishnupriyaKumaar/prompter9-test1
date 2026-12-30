import { useState } from 'react';
import { Link } from 'react-router-dom';
import { FilePlus2, FolderOpen, Search, Trash2, Video } from 'lucide-react';
import { Button, Empty, Page, when } from '../components/ui.jsx';
import { FolderNav, MoveTo, inFolder } from '../components/Folders.jsx';
import Guide from '../components/Guide.jsx';
import { useApp, useData } from '../state/app.jsx';
import { deleteScript, listScripts, saveScript } from '../modules/storage/repo.js';
import { docToText, formatTime, readingSeconds } from '../modules/scripts/text.js';

/** Stored files: every saved script in folders, like My videos. Tap one to edit it, or record it straight away. */
export default function Library() {
  const { defaultLook, ask, toast } = useApp();
  const scripts = useData(listScripts);
  const [query, setQuery] = useState('');
  const [folder, setFolder] = useState(null);
  if (!scripts) return null;
  const q = query.trim().toLowerCase();
  const shown = scripts.filter((s) => inFolder(s, folder) && (!q || s.title.toLowerCase().includes(q) || docToText(s.doc).toLowerCase().includes(q)));

  const remove = async (s) => {
    if (!(await ask({ title: `Delete “${s.title}”?`, text: 'Recordings made with it are kept.', action: 'Delete script', danger: true }))) return;
    await deleteScript(s.id);
    toast('Script deleted');
  };

  return (
    <Page title="Stored files" actions={<Button kind="primary" icon={FilePlus2} to="/write">Add your script</Button>}>
      {!scripts.length ? (
        <div className="space-y-5">
          <div id="library-folders"><FolderNav kind="scripts" items={scripts} selected={folder} onSelect={setFolder} /></div>
          <Empty icon={FolderOpen} title="Your first script is waiting to be written" text="Everything you add or upload is kept safe here, ready whenever you are.">
            <Button kind="primary" icon={FilePlus2} to="/write">Add your script</Button>
          </Empty>
        </div>
      ) : (
        <div className="grid items-start gap-6 md:grid-cols-[210px_1fr] md:gap-10">
          <div id="library-folders"><FolderNav kind="scripts" items={scripts} selected={folder} onSelect={setFolder} /></div>
          <div className="min-w-0">
            {scripts.length > 4 && (
              <div className="relative mb-4">
                <Search size={18} className="pointer-events-none absolute left-3.5 top-3.5 text-mute" aria-hidden />
                <input type="search" aria-label="Search scripts" placeholder="Search your scripts" className="field h-12 rounded-2xl bg-panel pl-11" value={query} onChange={(e) => setQuery(e.target.value)} />
              </div>
            )}
            <ul className="space-y-3">
              {shown.map((s) => (
                <li key={s.id} className="rounded-3xl border border-line bg-panel p-4 sm:p-5">
                  <div className="flex items-center gap-3">
                    <Link to={`/editor/${s.id}`} className="group min-w-0 flex-1">
                      <span translate="no" className="block truncate text-lg font-semibold group-hover:text-violet">{s.title}</span>
                      <span className="num mt-0.5 block text-sm text-mute">{s.words} words, {formatTime(readingSeconds(s.words, defaultLook.wpm))}. {when(s.updatedAt)}</span>
                    </Link>
                    <Button kind="record" size="sm" icon={Video} to={`/studio/${s.id}`}>Record</Button>
                  </div>
                  <div className="mt-3 flex items-center gap-2">
                    <MoveTo kind="scripts" value={s.folder} onMove={(f) => saveScript({ id: s.id, folder: f })} className="!h-9 min-w-0 flex-1 text-sm" />
                    <Button kind="quiet" size="sm" icon={Trash2} aria-label={`Delete ${s.title}`} title="Delete" onClick={() => remove(s)} />
                  </div>
                </li>
              ))}
            </ul>
            {!shown.length && <p className="py-10 text-center text-mute">{q ? `Nothing matches “${query}”.` : 'This folder is empty. Move scripts here with the folder menu under each one.'}</p>}
          </div>
        </div>
      )}
      <Guide page="library" />
    </Page>
  );
}
