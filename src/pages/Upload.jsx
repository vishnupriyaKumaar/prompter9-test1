import { useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { CircleAlert, CircleCheck, FileUp, FolderUp, LoaderCircle } from 'lucide-react';
import { Button, Page } from '../components/ui.jsx';
import Guide from '../components/Guide.jsx';
import { useApp } from '../state/app.jsx';
import { ACCEPT, filesFromDrop, filesFromInput, importFile, isSupported } from '../modules/scripts/importers.js';
import { toDoc } from '../modules/scripts/editorKit.js';
import { saveFile, saveScript } from '../modules/storage/repo.js';
import { storageMessage } from '../modules/storage/db.js';

export default function Upload() {
  const navigate = useNavigate();
  const { toast } = useApp();
  const [results, setResults] = useState([]);
  const [busy, setBusy] = useState(false);
  const [over, setOver] = useState(false);
  const fileInput = useRef(null);
  const folderInput = useRef(null);
  const canFolder = 'webkitdirectory' in document.createElement('input');

  const take = async (list) => {
    const files = list.filter(({ file }) => isSupported(file.name));
    const skipped = list.length - files.length;
    if (!files.length) {
      toast(list.length ? 'None of those files are PDF, DOC, DOCX or TXT.' : 'That folder is empty.', { tone: 'error' });
      return;
    }
    setBusy(true);
    const rows = files.map(({ file, path }) => ({ name: file.name, path, state: 'reading' }));
    setResults(rows);
    let last;
    let done = 0;
    for (let i = 0; i < files.length; i++) {
      const { file, path } = files[i];
      try {
        const { title, content, warning } = await importFile(file);
        const script = await saveScript({ title, doc: toDoc(content), folder: path, source: { name: file.name, size: file.size } });
        await saveFile(script.id, file);
        rows[i] = { ...rows[i], state: 'done', id: script.id, words: script.words, warning };
        if (warning && files.length === 1) toast(warning, { tone: 'error' });
        last = script;
        done++;
      } catch (e) {
        rows[i] = { ...rows[i], state: 'failed', error: storageMessage(e) };
      }
      setResults([...rows]);
    }
    setBusy(false);
    if (skipped) toast(`${skipped} ${skipped === 1 ? 'file was' : 'files were'} skipped: not PDF, DOC, DOCX or TXT.`);
    if (files.length === 1 && done) navigate(`/editor/${last.id}`);
  };

  const drop = async (e) => {
    e.preventDefault();
    setOver(false);
    if (!busy) take(await filesFromDrop(e.dataTransfer));
  };
  const picked = (e) => {
    const list = filesFromInput(e.target.files);
    e.target.value = '';
    if (list.length) take(list);
  };

  return (
    <Page title="Upload" intro="Bring in a PDF, Word or text file. Each one becomes a script you can record.">
      <div className="mx-auto max-w-2xl">
        <section>
          <div
            onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)} onDrop={drop}
            id="upload-drop" className={`rounded-3xl border-2 border-dashed p-6 transition-colors sm:p-10 ${over ? 'border-cue bg-cue/10' : 'border-violet/60 bg-panel'}`}
          >
            <FileUp size={34} className="text-cuetext" aria-hidden />
            <h2 className="mt-4 text-xl font-semibold">Drop files or a folder here</h2>
            <p className="mt-1.5 text-mute">PDF, DOC, DOCX or TXT. Folders keep their structure in your library.</p>
            <div className="mt-6 flex flex-wrap gap-2">
              <Button kind="primary" icon={FileUp} busy={busy} onClick={() => fileInput.current.click()}>Choose files</Button>
              {canFolder && <Button icon={FolderUp} disabled={busy} onClick={() => folderInput.current.click()}>Choose a folder</Button>}
            </div>
            <input ref={fileInput} type="file" multiple accept={ACCEPT} hidden onChange={picked} data-testid="files" />
            <input ref={folderInput} type="file" webkitdirectory="" hidden onChange={picked} data-testid="folder" />
          </div>
          {results.length > 0 && (
            <ul className="mt-5 divide-y divide-line/70" aria-label="Upload results">
              {results.map((r, i) => (
                <li key={i} className="flex items-start gap-3 py-3">
                  {r.state === 'reading' ? <LoaderCircle size={19} className="mt-0.5 shrink-0 animate-spin text-mute" /> : r.state === 'done' && !r.warning ? <CircleCheck size={19} className="mt-0.5 shrink-0 text-blue" /> : <CircleAlert size={19} className={`mt-0.5 shrink-0 ${r.warning ? 'text-cue' : 'text-live'}`} />}
                  <div className="min-w-0 flex-1">
                    <p translate="no" className="truncate font-medium">{r.name}</p>
                    <p className="text-sm text-mute">{r.error || r.warning || [r.path, r.words !== undefined && `${r.words} words`].filter(Boolean).join(', ') || 'Reading'}</p>
                  </div>
                  {r.id && <Button size="sm" to={`/editor/${r.id}`}>Open</Button>}
                </li>
              ))}
            </ul>
          )}
          {results.length > 1 && !busy && <p className="mt-3 text-sm"><Link className="text-blue underline" to="/library">See them in Stored files</Link></p>}
        </section>
      </div>
      <Guide page="upload" />
    </Page>
  );
}
