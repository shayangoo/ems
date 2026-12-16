import React, { useCallback, useMemo, useRef, useState } from 'react';
import { BookOpen, FileUp, Layers, Upload } from 'lucide-react';
import { PRELOADED_QUESTIONS } from './data/questions';
import { parseSrtTextToMcqs } from './lib/srtParser';
import {
  applySrsReview,
  clearLocalBank,
  loadLocalBank,
  loadSrsMap,
  saveLocalBank,
  saveSrsMap,
} from './lib/srs';
import type {
  ActiveTab,
  LocalBank,
  McqQuestion,
  SrsCardState,
  StudyMode,
} from './types';
import { FlashcardDeck } from './components/FlashcardDeck';
import { QuestionBankList } from './components/QuestionBankList';
import { BankManageView } from './components/BankManageView';

export default function App() {
  const quickUploadRef = useRef<HTMLInputElement | null>(null);

  const [activeTab, setActiveTab] = useState<ActiveTab>('study');
  const [localBank, setLocalBank] = useState<LocalBank | null>(() => loadLocalBank());
  const [srsMap, setSrsMap] = useState<Record<string, SrsCardState>>(() => loadSrsMap());

  const [selectedChapter, setSelectedChapter] = useState<number | 'all'>('all');
  const [selectedSource, setSelectedSource] = useState<string>('all');
  const [studyMode, setStudyMode] = useState<StudyMode>('srs');
  const [jumpToQuestionId, setJumpToQuestionId] = useState<string | null>(null);

  const [isImporting, setIsImporting] = useState(false);
  const [importStatus, setImportStatus] = useState<string | null>(null);
  const [importError, setImportError] = useState<string | null>(null);

  const questions = useMemo(() => {
    const map = new Map<string, McqQuestion>();
    for (const q of PRELOADED_QUESTIONS) {
      map.set(q.id, q);
    }
    if (localBank) {
      for (const q of localBank.questions) {
        map.set(q.id, q);
      }
    }
    return Array.from(map.values()).sort(
      (a, b) => a.chapter - b.chapter || a.fileName.localeCompare(b.fileName)
    );
  }, [localBank]);

  const mergeQuestionsIntoLocalBank = useCallback(
    (newQuestions: McqQuestion[], fileName: string) => {
      if (newQuestions.length === 0) return;
      const fileId = newQuestions[0].fileId;

      setLocalBank((prev) => {
        const existingFiles = { ...(prev?.files || {}) };
        const existingQuestions = (prev?.questions || []).filter(
          (q) => q.fileId !== fileId
        );
        existingFiles[fileId] = {
          fileId,
          fileName,
          questionCount: newQuestions.length,
        };
        const updated: LocalBank = {
          files: existingFiles,
          questions: [...existingQuestions, ...newQuestions],
          updatedAt: Date.now(),
        };
        saveLocalBank(updated);
        return updated;
      });
    },
    []
  );

  const handleUploadSrtFiles = useCallback(
    async (fileList: FileList) => {
      const files = Array.from(fileList);
      if (files.length === 0) return;

      setIsImporting(true);
      setImportError(null);
      setImportStatus(`Preparing ${files.length} file(s)...`);

      try {
        let totalAdded = 0;
        for (let i = 0; i < files.length; i++) {
          const file = files[i];
          setImportStatus(`Extracting MCQs from ${file.name} (${i + 1}/${files.length})...`);
          const text = await file.text();
          const parsed = await parseSrtTextToMcqs(file.name, text);
          mergeQuestionsIntoLocalBank(parsed, file.name);
          totalAdded += parsed.length;
        }
        setImportStatus(`Added ${totalAdded} questions from ${files.length} file(s).`);
        if (totalAdded > 0) {
          setActiveTab('study');
        }
      } catch (err) {
        setImportError(
          err instanceof Error ? err.message : 'Failed to parse .srt files.'
        );
      } finally {
        setIsImporting(false);
      }
    },
    [mergeQuestionsIntoLocalBank]
  );

  const handlePasteSrtText = useCallback(
    async (fileName: string, text: string, chapter?: number) => {
      setIsImporting(true);
      setImportError(null);
      setImportStatus(`Extracting MCQs for Chapter ${chapter ?? 24}...`);
      try {
        const parsed = await parseSrtTextToMcqs(fileName, text, chapter);
        mergeQuestionsIntoLocalBank(parsed, fileName);
        setImportStatus(`Added ${parsed.length} questions.`);
        if (parsed.length > 0) {
          setActiveTab('study');
        }
      } catch (err) {
        setImportError(
          err instanceof Error ? err.message : 'Failed to extract questions.'
        );
      } finally {
        setIsImporting(false);
      }
    },
    [mergeQuestionsIntoLocalBank]
  );

  const handleImportJsonBackup = useCallback(
    (importedQuestions: McqQuestion[], importedSrs?: Record<string, SrsCardState>) => {
      const files: LocalBank['files'] = {};
      for (const q of importedQuestions) {
        const fid = q.fileId || 'imported';
        if (!files[fid]) {
          files[fid] = {
            fileId: fid,
            fileName: q.fileName || 'Imported Deck',
            questionCount: 0,
          };
        }
        files[fid].questionCount += 1;
      }
      const nextBank: LocalBank = {
        files,
        questions: importedQuestions,
        updatedAt: Date.now(),
      };
      saveLocalBank(nextBank);
      setLocalBank(nextBank);

      if (importedSrs) {
        saveSrsMap(importedSrs);
        setSrsMap(importedSrs);
      }
    },
    []
  );

  const handleClearLocalImports = useCallback(() => {
    clearLocalBank();
    setLocalBank(null);
    setImportStatus(null);
    setImportError(null);
  }, []);

  const handleRateCard = useCallback((questionId: string, known: boolean) => {
    setSrsMap((prev) => {
      const next = {
        ...prev,
        [questionId]: applySrsReview(prev[questionId], known),
      };
      saveSrsMap(next);
      return next;
    });
  }, []);

  const handleUndoLast = useCallback((prevMap: Record<string, SrsCardState>) => {
    setSrsMap(prevMap);
    saveSrsMap(prevMap);
  }, []);

  const handleResetFilterProgress = useCallback((questionIds: string[]) => {
    setSrsMap((prev) => {
      const next = { ...prev };
      for (const id of questionIds) {
        delete next[id];
      }
      saveSrsMap(next);
      return next;
    });
  }, []);

  const handleResetAllSrs = useCallback(() => {
    setSrsMap({});
    saveSrsMap({});
  }, []);

  return (
    <div className="min-h-screen bg-[#F6F8FA] text-slate-900 flex flex-col">
      {/* Top Bar: Strict 3-Zone Contract */}
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-md border-b border-slate-200">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 h-13 sm:h-16 flex items-center justify-between gap-4 sm:gap-8">
          {/* Zone 1: Brand */}
          <button
            type="button"
            onClick={() => setActiveTab('study')}
            className="font-display text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0"
          >
            EMS Recall
          </button>

          {/* Zone 2: Nav Links */}
          <nav className="flex items-center gap-4 sm:gap-6 text-xs sm:text-sm font-medium text-slate-600">
            <button
              type="button"
              onClick={() => setActiveTab('study')}
              className={`inline-flex items-center gap-1.5 py-1 border-b-2 transition-colors whitespace-nowrap shrink-0 min-h-[40px] ${
                activeTab === 'study'
                  ? 'border-sky-700 text-slate-900 font-semibold'
                  : 'border-transparent hover:text-slate-900'
              }`}
            >
              <Layers className="w-4 h-4 hidden sm:inline" />
              <span>Study</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('bank')}
              className={`inline-flex items-center gap-1.5 py-1 border-b-2 transition-colors whitespace-nowrap shrink-0 min-h-[40px] ${
                activeTab === 'bank'
                  ? 'border-sky-700 text-slate-900 font-semibold'
                  : 'border-transparent hover:text-slate-900'
              }`}
            >
              <BookOpen className="w-4 h-4 hidden sm:inline" />
              <span>Question Bank</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('manage')}
              className={`inline-flex items-center gap-1.5 py-1 border-b-2 transition-colors whitespace-nowrap shrink-0 min-h-[40px] ${
                activeTab === 'manage'
                  ? 'border-sky-700 text-slate-900 font-semibold'
                  : 'border-transparent hover:text-slate-900'
              }`}
            >
              <FileUp className="w-4 h-4 hidden sm:inline" />
              <span>Import Files</span>
            </button>
          </nav>

          {/* Zone 3: Primary Action */}
          <div className="hidden sm:flex items-center shrink-0">
            <button
              type="button"
              onClick={() => quickUploadRef.current?.click()}
              disabled={isImporting}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-slate-900 text-white text-xs font-medium hover:bg-slate-800 disabled:opacity-60 whitespace-nowrap shrink-0 min-h-[38px]"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>{isImporting ? 'Importing...' : 'Add .srt Files'}</span>
            </button>
            <input
              ref={quickUploadRef}
              type="file"
              multiple
              accept=".srt,.txt,text/plain"
              onChange={(e) => {
                if (e.target.files && e.target.files.length > 0) {
                  void handleUploadSrtFiles(e.target.files);
                  e.target.value = '';
                }
              }}
              className="hidden"
            />
          </div>
        </div>
      </header>

      <main className="max-w-5xl w-full mx-auto px-4 sm:px-6 pt-4 sm:pt-6 flex-1">
        {isImporting && activeTab !== 'manage' && (
          <div className="mb-4 bg-white border border-sky-200 rounded-xl p-4 text-sm font-medium text-sky-900">
            {importStatus || 'Extracting questions...'}
          </div>
        )}

        {questions.length === 0 && activeTab !== 'manage' ? (
          <div className="bg-white border border-slate-200 rounded-2xl p-8 sm:p-10 text-center">
            <FileUp className="w-8 h-8 text-sky-700 mx-auto mb-3" />
            <h1 className="font-display text-xl font-bold text-slate-900 mb-2">
              Chapters 24–28 Question Bank Ready to Load
            </h1>
            <p className="text-sm text-slate-600 max-w-md mx-auto mb-6">
              Select your <span className="font-mono text-xs">.srt</span> files from your device (or paste them in chat to embed permanently). No sign-in required.
            </p>
            <div className="flex flex-wrap items-center justify-center gap-3">
              <button
                type="button"
                onClick={() => quickUploadRef.current?.click()}
                disabled={isImporting}
                className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-slate-900 text-white text-sm font-semibold hover:bg-slate-800 min-h-[44px]"
              >
                <Upload className="w-4 h-4" />
                <span>Choose .srt Files</span>
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('manage')}
                className="inline-flex items-center gap-2 px-5 py-3 rounded-xl border border-slate-200 bg-white text-slate-700 text-sm font-medium hover:bg-slate-50 min-h-[44px]"
              >
                <span>Paste Text or Import JSON</span>
              </button>
            </div>
          </div>
        ) : activeTab === 'study' ? (
          <FlashcardDeck
            questions={questions}
            srsMap={srsMap}
            selectedChapter={selectedChapter}
            onSelectChapter={setSelectedChapter}
            selectedSource={selectedSource}
            onSelectSource={setSelectedSource}
            studyMode={studyMode}
            onChangeStudyMode={setStudyMode}
            jumpToQuestionId={jumpToQuestionId}
            onClearJump={() => setJumpToQuestionId(null)}
            onRateCard={handleRateCard}
            onUndoLast={handleUndoLast}
            onResetFilterProgress={handleResetFilterProgress}
          />
        ) : activeTab === 'bank' ? (
          <QuestionBankList
            questions={questions}
            srsMap={srsMap}
            selectedChapter={selectedChapter}
            onSelectChapter={setSelectedChapter}
            onJumpToCard={(qId) => {
              setStudyMode('browse');
              setJumpToQuestionId(qId);
              setActiveTab('study');
            }}
          />
        ) : (
          <BankManageView
            questions={questions}
            localBank={localBank}
            srsMap={srsMap}
            isImporting={isImporting}
            importStatus={importStatus}
            importError={importError}
            onUploadSrtFiles={handleUploadSrtFiles}
            onPasteSrtText={handlePasteSrtText}
            onImportJsonBackup={handleImportJsonBackup}
            onClearLocalImports={handleClearLocalImports}
            onResetAllSrs={handleResetAllSrs}
          />
        )}
      </main>
    </div>
  );
}
