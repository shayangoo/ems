import React, { useRef, useState } from 'react';
import {
  Download,
  FileText,
  FileUp,
  RotateCcw,
  Trash2,
  Upload,
} from 'lucide-react';
import type { LocalBank, McqQuestion, SrsCardState } from '../types';

interface BankManageViewProps {
  questions: McqQuestion[];
  localBank: LocalBank | null;
  srsMap: Record<string, SrsCardState>;
  isImporting: boolean;
  importStatus: string | null;
  importError: string | null;
  onUploadSrtFiles: (files: FileList) => void;
  onPasteSrtText: (fileName: string, text: string, chapter?: number) => void;
  onImportJsonBackup: (questions: McqQuestion[], srs?: Record<string, SrsCardState>) => void;
  onClearLocalImports: () => void;
  onResetAllSrs: () => void;
}

export const BankManageView: React.FC<BankManageViewProps> = ({
  questions,
  localBank,
  srsMap,
  isImporting,
  importStatus,
  importError,
  onUploadSrtFiles,
  onPasteSrtText,
  onImportJsonBackup,
  onClearLocalImports,
  onResetAllSrs,
}) => {
  const srtInputRef = useRef<HTMLInputElement | null>(null);
  const jsonInputRef = useRef<HTMLInputElement | null>(null);

  const [pasteText, setPasteText] = useState('');
  const [pasteChapter, setPasteChapter] = useState<number>(24);
  const [pasteSource, setPasteSource] = useState<string>('Pretest');
  const [confirmAction, setConfirmAction] = useState<'clear' | 'reset' | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [isDraggingOver, setIsDraggingOver] = useState(false);

  const fileList = localBank ? Object.values(localBank.files) : [];

  const handleExport = () => {
    if (questions.length === 0) return;
    const payload = {
      exportedAt: Date.now(),
      questions,
      srsMap,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `ems-recall-deck-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleJsonChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as {
        questions?: McqQuestion[];
        deck?: { questions?: McqQuestion[] };
        srsMap?: Record<string, SrsCardState>;
      };
      const qs = parsed.questions || parsed.deck?.questions;
      if (!Array.isArray(qs)) {
        throw new Error('Invalid EMS Recall JSON file.');
      }
      onImportJsonBackup(qs, parsed.srsMap);
      setNotice(`Loaded ${qs.length} questions from ${file.name}.`);
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Failed to import JSON file.');
    } finally {
      e.target.value = '';
    }
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDraggingOver(false);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      onUploadSrtFiles(e.dataTransfer.files);
    }
  };

  const handlePasteSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!pasteText.trim()) return;
    onPasteSrtText(`Chapter_${pasteChapter}_${pasteSource}.srt`, pasteText, pasteChapter);
    setPasteText('');
  };

  return (
    <div className="flex flex-col gap-4 pb-10">
      {/* Drop / Upload .srt Files */}
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setIsDraggingOver(true);
        }}
        onDragLeave={() => setIsDraggingOver(false)}
        onDrop={handleDrop}
        className={`bg-white border-2 border-dashed rounded-2xl p-6 sm:p-8 text-center transition-colors ${
          isDraggingOver ? 'border-sky-600 bg-sky-50/40' : 'border-slate-300'
        }`}
      >
        <FileUp className="w-8 h-8 text-sky-700 mx-auto mb-3" />
        <h2 className="font-display text-lg font-bold text-slate-900 mb-1">
          Load .srt Question Files
        </h2>
        <p className="text-sm text-slate-600 max-w-lg mx-auto mb-5">
          Select or drag your Chapters 24–28 <span className="font-mono text-xs">.srt</span> or <span className="font-mono text-xs">.txt</span> files from your computer or phone. No sign-in required.
        </p>

        <div className="flex flex-wrap items-center justify-center gap-3">
          <button
            type="button"
            onClick={() => srtInputRef.current?.click()}
            disabled={isImporting}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-slate-900 text-white text-sm font-semibold hover:bg-slate-800 disabled:opacity-60 min-h-[44px]"
          >
            <Upload className="w-4 h-4" />
            <span>{isImporting ? 'Extracting...' : 'Choose .srt Files'}</span>
          </button>
          <input
            ref={srtInputRef}
            type="file"
            multiple
            accept=".srt,.txt,text/plain"
            onChange={(e) => {
              if (e.target.files && e.target.files.length > 0) {
                onUploadSrtFiles(e.target.files);
                e.target.value = '';
              }
            }}
            className="hidden"
          />
        </div>

        {importStatus && (
          <div className="mt-4 text-sm text-sky-800 bg-sky-50 border border-sky-200 rounded-lg px-4 py-2.5 text-left">
            {importStatus}
          </div>
        )}
        {importError && (
          <div
            role="alert"
            className="mt-4 text-sm text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-4 py-2.5 text-left"
          >
            {importError}
          </div>
        )}
      </div>

      {/* Paste SRT Text Directly */}
      <form
        onSubmit={handlePasteSubmit}
        className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 flex flex-col gap-3"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-display text-base font-semibold text-slate-900">
            Or Paste .srt Text
          </h3>
          <div className="flex items-center gap-2">
            <select
              value={pasteChapter}
              onChange={(e) => setPasteChapter(Number(e.target.value))}
              aria-label="Chapter"
              className="px-2.5 py-1.5 text-xs font-medium bg-slate-50 border border-slate-200 rounded-lg text-slate-800 min-h-[36px]"
            >
              {[24, 25, 26, 27, 28].map((ch) => (
                <option key={ch} value={ch}>
                  Chapter {ch}
                </option>
              ))}
            </select>
            <select
              value={pasteSource}
              onChange={(e) => setPasteSource(e.target.value)}
              aria-label="Test Type"
              className="px-2.5 py-1.5 text-xs font-medium bg-slate-50 border border-slate-200 rounded-lg text-slate-800 min-h-[36px]"
            >
              <option value="Pretest">Pretest</option>
              <option value="Homework">Homework</option>
              <option value="Post-Test">Post-Test</option>
              <option value="Chapter Test">Chapter Test</option>
            </select>
          </div>
        </div>

        <textarea
          value={pasteText}
          onChange={(e) => setPasteText(e.target.value)}
          rows={4}
          placeholder="Paste raw .srt subtitle text or copied Pearson MCQ text here..."
          className="w-full p-3 text-sm bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:bg-white focus:border-sky-500 font-mono"
        />

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={isImporting || !pasteText.trim()}
            className="px-4 py-2 rounded-lg bg-sky-700 text-white text-sm font-medium hover:bg-sky-800 disabled:opacity-50 min-h-[40px]"
          >
            Extract & Add Questions
          </button>
        </div>
      </form>

      {/* Export / Import JSON & Reset Controls */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6">
        <h3 className="font-display text-base font-semibold text-slate-900 mb-1">
          Deck Backup & Progress
        </h3>
        <p className="text-sm text-slate-600 mb-4">
          Export your current deck ({questions.length} questions) as JSON to load onto another device instantly, or reset your review intervals.
        </p>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={handleExport}
            disabled={questions.length === 0}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border border-slate-200 bg-white text-slate-700 text-sm font-medium hover:bg-slate-50 disabled:opacity-50 min-h-[44px]"
          >
            <Download className="w-4 h-4" />
            <span>Export JSON</span>
          </button>

          <button
            type="button"
            onClick={() => jsonInputRef.current?.click()}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border border-slate-200 bg-white text-slate-700 text-sm font-medium hover:bg-slate-50 min-h-[44px]"
          >
            <Upload className="w-4 h-4" />
            <span>Import JSON</span>
          </button>
          <input
            ref={jsonInputRef}
            type="file"
            accept="application/json"
            onChange={handleJsonChange}
            className="hidden"
          />

          <button
            type="button"
            onClick={() => setConfirmAction('reset')}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border border-rose-200 bg-rose-50 text-rose-700 text-sm font-medium hover:bg-rose-100 min-h-[44px]"
          >
            <RotateCcw className="w-4 h-4" />
            <span>Reset SRS Progress</span>
          </button>

          {fileList.length > 0 && (
            <button
              type="button"
              onClick={() => setConfirmAction('clear')}
              className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border border-slate-200 text-slate-600 text-sm font-medium hover:bg-slate-50 ml-auto min-h-[44px]"
            >
              <Trash2 className="w-4 h-4" />
              <span>Clear Imported Files</span>
            </button>
          )}
        </div>

        {notice && (
          <div className="mt-3 text-sm text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg px-4 py-2.5">
            {notice}
          </div>
        )}
      </div>

      {/* Confirmation Dialog */}
      {confirmAction && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div className="bg-white border border-slate-200 rounded-2xl max-w-md w-full p-6 shadow-lg">
            <h4 className="font-display text-lg font-bold text-slate-900 mb-2">
              {confirmAction === 'clear'
                ? 'Clear locally imported files?'
                : 'Reset all spaced-repetition progress?'}
            </h4>
            <p className="text-sm text-slate-600 mb-5">
              {confirmAction === 'clear'
                ? 'This removes questions imported on this browser. Built-in questions stay intact.'
                : 'This resets all review intervals and mastery streaks on this device.'}
            </p>
            <div className="flex items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setConfirmAction(null)}
                className="px-4 py-2 rounded-lg border border-slate-200 text-sm font-medium text-slate-700 hover:bg-slate-50 min-h-[40px]"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  const action = confirmAction;
                  setConfirmAction(null);
                  if (action === 'clear') onClearLocalImports();
                  else onResetAllSrs();
                }}
                className="px-4 py-2 rounded-lg bg-rose-600 text-white text-sm font-medium hover:bg-rose-700 min-h-[40px]"
              >
                Confirm
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Loaded Files List */}
      {fileList.length > 0 && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-100 flex items-center justify-between">
            <h3 className="font-display text-sm font-semibold text-slate-900">
              Loaded Local Files
            </h3>
            <span className="text-xs font-mono tabular-nums text-slate-500">
              {fileList.length} files
            </span>
          </div>
          <div className="divide-y divide-slate-100">
            {fileList.map((f) => (
              <div
                key={f.fileId}
                className="px-5 py-3 flex items-center justify-between gap-3 text-sm"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <FileText className="w-4 h-4 text-slate-400 shrink-0" />
                  <span className="truncate font-medium text-slate-800">
                    {f.fileName}
                  </span>
                </div>
                <span className="text-xs font-mono tabular-nums text-slate-500 whitespace-nowrap shrink-0">
                  {f.questionCount} Qs
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
