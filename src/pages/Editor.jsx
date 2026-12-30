import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { EditorContent, useEditor, useEditorState } from '@tiptap/react';
import { Bold, FileX, Highlighter, Redo2, Save, Undo2, Video } from 'lucide-react';
import { Button, Empty, Notice } from '../components/ui.jsx';
import { LayoutChoice, SpeedControl, TextAreaControl, TextSizeControl, TopLinesControl } from '../components/QuickSetup.jsx';
import { useApp } from '../state/app.jsx';
import Guide from '../components/Guide.jsx';
import { extensions } from '../modules/scripts/editorKit.js';
import { clearDraft, getDraft, getScript, saveDraft, saveScript } from '../modules/storage/repo.js';
import { storageMessage } from '../modules/storage/db.js';
import { docToText, emptyDoc, formatTime, readingSeconds, tokenize } from '../modules/scripts/text.js';

export default function EditorPage() {
  const params = useParams();
  const id = params.id || 'new';
  const [start, setStart] = useState(null);
  useEffect(() => {
    let live = true;
    setStart(null);
    Promise.all([id === 'new' ? null : getScript(id), getDraft(id)]).then(([script, draft]) => live && setStart({ script, draft }));
    return () => {
      live = false;
    };
  }, [id]);
  if (!start) return null;
  if (id !== 'new' && !start.script) {
    return (
      <main className="mx-auto max-w-2xl px-4 pt-10">
        <Empty icon={FileX} title="This script is gone" text="It was deleted, or it belongs to another account."><Button to="/library">Open stored files</Button></Empty>
      </main>
    );
  }
  return <Workspace key={id} id={id} {...start} />;
}

/** Selects the sentence around the cursor, so one tap highlights all of it. */
function sentenceRange(state) {
  const { $from, empty, from, to } = state.selection;
  if (!empty) return { from, to };
  const text = $from.parent.textBetween(0, $from.parent.content.size, ' ', ' ');
  const at = $from.parentOffset;
  const isEnd = (i) => /[.!?।…]/.test(text[i]) && (i + 1 >= text.length || /[\s"”’)]/.test(text[i + 1]));
  let a = at;
  while (a > 0 && !isEnd(a - 1)) a--;
  while (a < at && /\s/.test(text[a])) a++;
  let b = at;
  while (b < text.length && !isEnd(b)) b++;
  return { from: $from.start() + a, to: $from.start() + Math.min(text.length, b + 1) };
}

/** A script's name comes from its first words, so there is no title box to fill in. */
export const titleFrom = (doc) => {
  const first = docToText(doc).trim().split('\n').find((l) => l.trim()) || '';
  const words = first.trim().split(/\s+/);
  return words.slice(0, 7).join(' ').replace(/[,;:]$/, '') + (words.length > 7 ? '…' : '') || 'Untitled script';
};

function Workspace({ id, script, draft }) {
  const navigate = useNavigate();
  const { defaultLook, updateSettings, toast } = useApp();
  const restored = Boolean(draft);
  const begin = draft || script || { doc: emptyDoc() };
  const [notice, setNotice] = useState(restored);
  const [dirty, setDirty] = useState(restored);
  const [version, setVersion] = useState(0);
  const look = defaultLook;
  const setLook = (patch) => updateSettings('look', patch);
  const touch = useCallback(() => {
    setDirty(true);
    setVersion((v) => v + 1);
  }, []);

  const editor = useEditor({
    extensions,
    content: begin.doc,
    onUpdate: touch,
    autofocus: id === 'new' ? 'end' : false,
    editorProps: { attributes: { 'aria-label': 'Your script', spellcheck: 'true' } },
  });
  const marks = useEditorState({ editor, selector: ({ editor: e }) => ({ bold: e?.isActive('bold'), highlight: e?.isActive('highlight'), undo: e?.can().undo(), redo: e?.can().redo() }) });
  const words = useMemo(() => (editor ? tokenize(editor.getJSON()).words.length : 0), [editor, version]);
  useEffect(() => {
    document.title = `${id === 'new' ? 'Add your script' : 'Edit script'} | Prompter9`;
  }, [id]);

  const latest = useRef();
  latest.current = { doc: () => editor?.getJSON() };
  useEffect(() => {
    if (!version) return undefined;
    const t = setTimeout(() => saveDraft({ id, doc: latest.current.doc() }).catch(() => {}), 600);
    return () => clearTimeout(t);
  }, [version, id]);

  const save = async () => {
    const doc = editor.getJSON();
    const saved = await saveScript({ ...(id !== 'new' && { id }), title: titleFrom(doc), doc });
    await clearDraft(id);
    setDirty(false);
    setNotice(false);
    return saved;
  };
  const guarded = (after) => async () => {
    try {
      after(dirty || id === 'new' ? await save() : script);
    } catch (e) {
      toast(storageMessage(e), { tone: 'error' });
    }
  };
  const onSave = guarded((s) => {
    toast('Script saved');
    if (id === 'new') navigate(`/editor/${s.id}`, { replace: true });
  });
  const onRecord = guarded((s) => navigate(`/studio/${s.id}`));
  const discard = async () => {
    await clearDraft(id);
    editor.commands.setContent(script?.doc || emptyDoc(), { emitUpdate: false });
    setVersion(0);
    setDirty(false);
    setNotice(false);
  };
  const saveRef = useRef();
  saveRef.current = onSave;
  useEffect(() => {
    const key = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        saveRef.current();
      }
    };
    addEventListener('keydown', key);
    return () => removeEventListener('keydown', key);
  }, []);

  const tool = (on) => (on ? '!border-violet !bg-violet !text-onaccent' : '');
  return (
    <main className="mx-auto max-w-3xl px-4 pb-36 pt-5 sm:px-6 sm:pt-8">
      <h1 className="text-[clamp(1.6rem,1.2rem+1.6vw,2.2rem)] font-bold">{id === 'new' ? 'Add your script' : 'Edit script'}</h1>
      <p className="mt-1 text-mute">{id === 'new' ? 'Say it your way. Your voice deserves to be heard.' : 'Polish it until it feels just like you.'}</p>
      {id === 'new' && <Guide page="write" />}
      {notice && (
        <div className="mt-4">
          <Notice action={script && <Button size="sm" onClick={discard}>Go back to the saved version</Button>}>Your unsaved changes from last time are back.</Notice>
        </div>
      )}

      <section id="editor-box" className="mt-5 overflow-hidden rounded-3xl border border-line bg-panel shadow-[0_10px_40px_var(--shade)]">
        <div className="flex flex-wrap items-center gap-2 border-b border-line px-3 py-2.5">
          <Button size="sm" kind="quiet" icon={Bold} className={tool(marks?.bold)} aria-pressed={Boolean(marks?.bold)} onClick={() => editor.chain().focus().toggleBold().run()}>Bold</Button>
          <Button
            size="sm" kind="quiet" icon={Highlighter} className={tool(marks?.highlight)} aria-pressed={Boolean(marks?.highlight)} title="Highlights the selected text, or the sentence at the cursor"
            onClick={() => {
              const caret = editor.state.selection.to;
              editor.chain().focus().setTextSelection(sentenceRange(editor.state)).toggleHighlight().setTextSelection(caret).run();
            }}
          >
            Highlight
          </Button>
          <span className="ml-auto flex">
            <Button size="sm" kind="quiet" icon={Undo2} aria-label="Undo" disabled={!marks?.undo} onClick={() => editor.chain().focus().undo().run()} />
            <Button size="sm" kind="quiet" icon={Redo2} aria-label="Redo" disabled={!marks?.redo} onClick={() => editor.chain().focus().redo().run()} />
          </span>
        </div>
        <div className="script-editor light-editor min-h-[42vh] px-5 py-5 text-[19px] leading-relaxed sm:px-8" data-empty-text="Type or paste your script here. Leave a blank line between paragraphs.">
          <EditorContent editor={editor} />
        </div>
        <p className="num flex flex-wrap justify-between gap-x-6 gap-y-1 border-t border-line px-5 py-3 text-sm text-mute sm:px-8" aria-live="polite">
          <span>{words} {words === 1 ? 'word' : 'words'}</span>
          <span>About <b className="font-semibold text-ink">{formatTime(readingSeconds(words, look.wpm))}</b> to read</span>
        </p>
      </section>

      <section id="editor-setup" className="mt-5 space-y-5 rounded-3xl border border-line bg-panel p-5 sm:p-6">
        <h2 className="text-lg font-semibold">Before you record</h2>
        <LayoutChoice look={look} set={setLook} />
        {look.layout === 'top' ? <TopLinesControl look={look} set={setLook} /> : <TextAreaControl look={look} set={setLook} />}
        <TextSizeControl look={look} set={setLook} />
        <SpeedControl look={look} set={setLook} />
        <p className="text-sm text-mute">You choose Manual, Timed or AI Auto Sync when you press record. More options are in Settings.</p>
      </section>

      <div className="fixed inset-x-0 bottom-0 z-20 border-t border-line bg-[color-mix(in_srgb,var(--bg)_92%,transparent)] px-4 pb-[max(0.9rem,env(safe-area-inset-bottom))] pt-3 backdrop-blur-xl">
        <div id="editor-record" className="mx-auto flex max-w-3xl gap-3">
          <Button icon={Save} size="lg" className="flex-1" onClick={onSave} disabled={!words || (!dirty && id !== 'new')}>{dirty || id === 'new' ? 'Save' : 'Saved'}</Button>
          <Button icon={Video} size="lg" kind="record" className="flex-[1.4]" disabled={!words} onClick={onRecord}>Start recording</Button>
        </div>
      </div>
    </main>
  );
}
