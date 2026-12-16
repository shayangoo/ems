import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Eye,
  EyeOff,
  RotateCcw,
  Shuffle,
  Undo2,
  X,
} from 'lucide-react';
import type { McqQuestion, SrsCardState, StudyMode } from '../types';
import { formatIntervalLabel, isCardDue, nextIntervalMinutes } from '../lib/srs';

interface FlashcardDeckProps {
  questions: McqQuestion[];
  srsMap: Record<string, SrsCardState>;
  selectedChapter: number | 'all';
  onSelectChapter: (chapter: number | 'all') => void;
  selectedSource: string;
  onSelectSource: (source: string) => void;
  studyMode: StudyMode;
  onChangeStudyMode: (mode: StudyMode) => void;
  jumpToQuestionId: string | null;
  onClearJump: () => void;
  onRateCard: (questionId: string, known: boolean) => void;
  onUndoLast: (prevMap: Record<string, SrsCardState>) => void;
  onResetFilterProgress: (questionIds: string[]) => void;
}

interface HistoryEntry {
  queue: string[];
  reviewedCount: number;
  knownCount: number;
  missedCount: number;
  prevSrsSnapshot: Record<string, SrsCardState>;
}

export const FlashcardDeck: React.FC<FlashcardDeckProps> = ({
  questions,
  srsMap,
  selectedChapter,
  onSelectChapter,
  selectedSource,
  onSelectSource,
  studyMode,
  onChangeStudyMode,
  jumpToQuestionId,
  onClearJump,
  onRateCard,
  onUndoLast,
  onResetFilterProgress,
}) => {
  const [alwaysShowAnswers, setAlwaysShowAnswers] = useState<boolean>(() => {
    return localStorage.getItem('ems_recall_always_show') === '1';
  });
  const [revealed, setRevealed] = useState(false);
  const [selectedOptionIdx, setSelectedOptionIdx] = useState<number | null>(null);
  const [queue, setQueue] = useState<string[]>([]);
  const [reviewedCount, setReviewedCount] = useState(0);
  const [knownCount, setKnownCount] = useState(0);
  const [missedCount, setMissedCount] = useState(0);
  const [history, setHistory] = useState<HistoryEntry[]>([]);
  const [shuffleSeed, setShuffleSeed] = useState(0);

  // Swipe gesture state
  const [dragX, setDragX] = useState(0);
  const [isDragging, setIsDragging] = useState(false);
  const [exitDirection, setExitDirection] = useState<'left' | 'right' | null>(null);
  const pointerStartRef = useRef<{
    id: number;
    x: number;
    y: number;
    lockedAxis: 'x' | 'y' | null;
    startTime: number;
  } | null>(null);

  const chapterCounts = useMemo(() => {
    const counts = new Map<number, number>();
    questions.forEach((q) => counts.set(q.chapter, (counts.get(q.chapter) || 0) + 1));
    return counts;
  }, [questions]);

  const availableChapters = useMemo(() => {
    return Array.from(chapterCounts.keys()).sort((a, b) => a - b);
  }, [chapterCounts]);

  const availableSources = useMemo(() => {
    const set = new Set<string>();
    questions.forEach((q) => {
      if (selectedChapter === 'all' || q.chapter === selectedChapter) {
        set.add(q.sourceType);
      }
    });
    return Array.from(set).sort();
  }, [questions, selectedChapter]);

  const filteredQuestions = useMemo(() => {
    return questions.filter((q) => {
      if (selectedChapter !== 'all' && q.chapter !== selectedChapter) return false;
      if (selectedSource !== 'all' && q.sourceType !== selectedSource) return false;
      return true;
    });
  }, [questions, selectedChapter, selectedSource]);

  const questionById = useMemo(() => {
    const map = new Map<string, McqQuestion>();
    questions.forEach((q) => map.set(q.id, q));
    return map;
  }, [questions]);

  // Rebuild queue when filter, mode, or shuffle changes
  useEffect(() => {
    const now = Date.now();
    let list = filteredQuestions;
    if (studyMode === 'srs') {
      list = filteredQuestions.filter((q) => isCardDue(srsMap[q.id], now));
      // Put lapsed / learning cards before brand new cards
      list = [...list].sort((a, b) => {
        const sa = srsMap[a.id];
        const sb = srsMap[b.id];
        const la = sa && sa.lapses > 0 && sa.reps === 0 ? 0 : sa ? 1 : 2;
        const lb = sb && sb.lapses > 0 && sb.reps === 0 ? 0 : sb ? 1 : 2;
        return la - lb;
      });
    }

    let ids = list.map((q) => q.id);

    if (shuffleSeed > 0) {
      ids = [...ids];
      for (let i = ids.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [ids[i], ids[j]] = [ids[j], ids[i]];
      }
    }

    if (jumpToQuestionId && filteredQuestions.some((q) => q.id === jumpToQuestionId)) {
      ids = [jumpToQuestionId, ...ids.filter((id) => id !== jumpToQuestionId)];
      onClearJump();
    }

    setQueue(ids);
    setReviewedCount(0);
    setKnownCount(0);
    setMissedCount(0);
    setHistory([]);
    setRevealed(false);
    setSelectedOptionIdx(null);
    setDragX(0);
    setExitDirection(null);
    // Intentionally depend only on filter/mode/shuffle/jump, not srsMap updates during active session
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedChapter, selectedSource, studyMode, shuffleSeed, filteredQuestions.length, jumpToQuestionId]);

  const currentId = queue[0];
  const currentCard = currentId ? questionById.get(currentId) : undefined;
  const currentSrs = currentId ? srsMap[currentId] : undefined;

  const isAnswerVisible = alwaysShowAnswers || revealed;

  const toggleAlwaysShow = () => {
    const next = !alwaysShowAnswers;
    setAlwaysShowAnswers(next);
    localStorage.setItem('ems_recall_always_show', next ? '1' : '0');
  };

  const commitDecision = useCallback(
    (known: boolean) => {
      if (!currentId || exitDirection) return;

      setExitDirection(known ? 'right' : 'left');

      setTimeout(() => {
        setHistory((prev) => [
          ...prev.slice(-24),
          {
            queue: [...queue],
            reviewedCount,
            knownCount,
            missedCount,
            prevSrsSnapshot: { ...srsMap },
          },
        ]);

        onRateCard(currentId, known);

        const rest = queue.slice(1);
        let nextQueue = rest;
        if (!known) {
          // Simplified Anki re-insertion: bring card back 4 cards later (or end if fewer remain)
          const insertAt = Math.min(4, rest.length);
          nextQueue = [...rest.slice(0, insertAt), currentId, ...rest.slice(insertAt)];
        }

        setQueue(nextQueue);
        setReviewedCount((c) => c + 1);
        if (known) setKnownCount((c) => c + 1);
        else setMissedCount((c) => c + 1);

        setRevealed(false);
        setSelectedOptionIdx(null);
        setDragX(0);
        setExitDirection(null);
      }, 170);
    },
    [currentId, exitDirection, queue, reviewedCount, knownCount, missedCount, srsMap, onRateCard]
  );

  const handleUndo = useCallback(() => {
    if (history.length === 0 || exitDirection) return;
    const last = history[history.length - 1];
    setHistory((prev) => prev.slice(0, -1));
    setQueue(last.queue);
    setReviewedCount(last.reviewedCount);
    setKnownCount(last.knownCount);
    setMissedCount(last.missedCount);
    onUndoLast(last.prevSrsSnapshot);
    setRevealed(false);
    setSelectedOptionIdx(null);
    setDragX(0);
  }, [history, exitDirection, onUndoLast]);

  // Keyboard shortcuts for fast PC study
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) {
        return;
      }
      if (!currentCard) return;

      if (e.key === 'ArrowLeft' || e.key === '1') {
        e.preventDefault();
        commitDecision(false);
      } else if (e.key === 'ArrowRight' || e.key === '2') {
        e.preventDefault();
        commitDecision(true);
      } else if (e.key === ' ' || e.key === 'Enter') {
        if (!alwaysShowAnswers) {
          e.preventDefault();
          setRevealed((r) => !r);
        }
      } else if (e.key.toLowerCase() === 'u' || (e.key.toLowerCase() === 'z' && (e.metaKey || e.ctrlKey))) {
        e.preventDefault();
        handleUndo();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [currentCard, alwaysShowAnswers, commitDecision, handleUndo]);

  // Pointer-based swipe handling (does not block vertical scroll)
  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (exitDirection) return;
    const target = e.target as HTMLElement;
    if (target.closest('button')) return; // Let option buttons click cleanly without swipe conflict
    pointerStartRef.current = {
      id: e.pointerId,
      x: e.clientX,
      y: e.clientY,
      lockedAxis: null,
      startTime: Date.now(),
    };
  };

  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const start = pointerStartRef.current;
    if (!start || start.id !== e.pointerId) return;

    const dx = e.clientX - start.x;
    const dy = e.clientY - start.y;

    if (!start.lockedAxis) {
      if (Math.abs(dx) > 12 && Math.abs(dx) > Math.abs(dy) * 1.35) {
        start.lockedAxis = 'x';
        setIsDragging(true);
      } else if (Math.abs(dy) > 12) {
        start.lockedAxis = 'y';
      }
    }

    if (start.lockedAxis === 'x') {
      setDragX(dx);
    }
  };

  const onPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    const start = pointerStartRef.current;
    if (!start || start.id !== e.pointerId) return;
    pointerStartRef.current = null;
    setIsDragging(false);

    if (start.lockedAxis !== 'x') {
      setDragX(0);
      return;
    }

    const dx = e.clientX - start.x;
    const elapsed = Math.max(1, Date.now() - start.startTime);
    const velocity = Math.abs(dx) / elapsed;

    if (dx > 85 || (dx > 42 && velocity > 0.45)) {
      commitDecision(true);
    } else if (dx < -85 || (dx < -42 && velocity > 0.45)) {
      commitDecision(false);
    } else {
      setDragX(0);
    }
  };

  const knowLabel = formatIntervalLabel(nextIntervalMinutes(currentSrs, true));

  const masteredCount = useMemo(() => {
    return filteredQuestions.filter((q) => (srsMap[q.id]?.reps ?? 0) >= 1).length;
  }, [filteredQuestions, srsMap]);

  const cardStatusLabel = !currentSrs
    ? 'New'
    : currentSrs.reps >= 2
      ? 'Mastered'
      : currentSrs.reps === 1
        ? 'Review'
        : 'Re-learning';

  // Transform style for smooth 60fps swipe physics
  const cardTransform = exitDirection
    ? `translate3d(${exitDirection === 'right' ? '120%' : '-120%'}, 0, 0) rotate(${exitDirection === 'right' ? 8 : -8}deg)`
    : `translate3d(${dragX}px, 0, 0) rotate(${Math.max(-7, Math.min(7, dragX * 0.03))}deg)`;

  return (
    <div className="flex flex-col gap-4 pb-24 md:pb-8">
      {/* Filter & Study Controls Bar */}
      <div className="flex flex-col gap-3 bg-white border border-slate-200 rounded-xl p-3 sm:p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          {/* Chapter Tabs */}
          <div className="flex items-center gap-1 overflow-x-auto pb-0.5 max-w-full">
            <button
              type="button"
              onClick={() => onSelectChapter('all')}
              className={`px-3 py-1.5 text-xs font-medium rounded-lg whitespace-nowrap shrink-0 transition-colors min-h-[36px] ${
                selectedChapter === 'all'
                  ? 'bg-slate-900 text-white'
                  : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
              }`}
            >
              All Ch ({questions.length})
            </button>
            {availableChapters.map((ch) => (
              <button
                key={ch}
                type="button"
                onClick={() => onSelectChapter(ch)}
                className={`px-3 py-1.5 text-xs font-medium rounded-lg whitespace-nowrap shrink-0 transition-colors min-h-[36px] ${
                  selectedChapter === ch
                    ? 'bg-slate-900 text-white'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                Ch {ch} ({chapterCounts.get(ch) || 0})
              </button>
            ))}
          </div>

          {/* Mode + Quick Controls */}
          <div className="flex items-center gap-2 flex-wrap">
            <div className="flex items-center p-0.5 bg-slate-100 rounded-lg">
              <button
                type="button"
                onClick={() => onChangeStudyMode('srs')}
                className={`px-2.5 py-1.5 text-xs font-medium rounded-md whitespace-nowrap shrink-0 transition-colors ${
                  studyMode === 'srs'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Spaced Rep
              </button>
              <button
                type="button"
                onClick={() => onChangeStudyMode('browse')}
                className={`px-2.5 py-1.5 text-xs font-medium rounded-md whitespace-nowrap shrink-0 transition-colors ${
                  studyMode === 'browse'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Browse All
              </button>
            </div>

            <button
              type="button"
              onClick={toggleAlwaysShow}
              title="Keep answers and reasonings visible on every card"
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg border whitespace-nowrap shrink-0 transition-colors min-h-[36px] ${
                alwaysShowAnswers
                  ? 'bg-sky-50 border-sky-200 text-sky-800'
                  : 'bg-white border-slate-200 text-slate-600 hover:text-slate-900'
              }`}
            >
              {alwaysShowAnswers ? (
                <Eye className="w-3.5 h-3.5" />
              ) : (
                <EyeOff className="w-3.5 h-3.5" />
              )}
              <span>{alwaysShowAnswers ? 'Answers On' : 'Quiz Mode'}</span>
            </button>

            <button
              type="button"
              onClick={() => setShuffleSeed((s) => s + 1)}
              title="Shuffle remaining cards"
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-slate-200 bg-white text-slate-600 hover:text-slate-900 hover:bg-slate-50 whitespace-nowrap shrink-0 min-h-[36px]"
            >
              <Shuffle className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Shuffle</span>
            </button>
          </div>
        </div>

        {/* Source filter & progress strip */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-2.5 border-t border-slate-100">
          <div className="flex items-center gap-1 overflow-x-auto">
            <button
              type="button"
              onClick={() => onSelectSource('all')}
              className={`px-2.5 py-1 text-xs font-medium rounded-md whitespace-nowrap shrink-0 transition-colors ${
                selectedSource === 'all'
                  ? 'bg-sky-50 text-sky-800'
                  : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              All Types
            </button>
            {availableSources.map((src) => (
              <button
                key={src}
                type="button"
                onClick={() => onSelectSource(src)}
                className={`px-2.5 py-1 text-xs font-medium rounded-md whitespace-nowrap shrink-0 transition-colors ${
                  selectedSource === src
                    ? 'bg-sky-50 text-sky-800'
                    : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                {src}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-3 text-xs font-mono tabular-nums text-slate-500">
            <span>{queue.length} left</span>
            <span aria-hidden="true">·</span>
            <span>
              {masteredCount}/{filteredQuestions.length} mastered
            </span>
            {reviewedCount > 0 && (
              <>
                <span aria-hidden="true">·</span>
                <span className="text-emerald-700">{knownCount} known</span>
                <span className="text-rose-700">{missedCount} missed</span>
              </>
            )}
          </div>
        </div>
      </div>

      {/* Main Flashcard Stage */}
      {currentCard ? (
        <div className="relative overflow-hidden py-1">
          <div
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
            onPointerCancel={onPointerUp}
            style={{
              transform: cardTransform,
              opacity: exitDirection ? 0 : 1,
              transition: isDragging
                ? 'none'
                : 'transform 200ms cubic-bezier(0.16, 1, 0.3, 1), opacity 170ms ease-out',
              touchAction: 'pan-y',
            }}
            className="relative bg-white border border-slate-200 rounded-2xl p-5 sm:p-8 shadow-sm select-none sm:select-text"
          >
            {/* Swipe directional feedback overlays */}
            {dragX > 28 && (
              <div
                aria-hidden="true"
                className="pointer-events-none absolute top-5 right-5 z-10 px-3 py-1.5 rounded-lg border-2 border-emerald-600 bg-emerald-50/95 text-emerald-700 font-display text-xs font-bold tracking-wide"
                style={{ opacity: Math.min(1, (dragX - 28) / 70) }}
              >
                KNOW · {knowLabel}
              </div>
            )}
            {dragX < -28 && (
              <div
                aria-hidden="true"
                className="pointer-events-none absolute top-5 left-5 z-10 px-3 py-1.5 rounded-lg border-2 border-rose-600 bg-rose-50/95 text-rose-700 font-display text-xs font-bold tracking-wide"
                style={{ opacity: Math.min(1, (-dragX - 28) / 70) }}
              >
                DON&apos;T KNOW · AGAIN SOON
              </div>
            )}

            {/* Quiet Unboxed Metadata */}
            <div className="flex flex-wrap items-center justify-between gap-2 mb-4 text-xs text-slate-500">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="font-medium text-slate-700">
                  Chapter {currentCard.chapter}
                </span>
                <span aria-hidden="true">·</span>
                <span>{currentCard.sourceType}</span>
                <span aria-hidden="true">·</span>
                <span>{cardStatusLabel}</span>
              </div>
              <span className="font-mono tabular-nums text-slate-400">
                Swipe ← / → or use keys
              </span>
            </div>

            {/* Full Question Stem */}
            <h2 className="font-display text-lg sm:text-xl font-semibold text-slate-900 leading-snug mb-6">
              {currentCard.question}
            </h2>

            {/* All Multiple Choice Options + Brief Reasonings */}
            <div className="flex flex-col gap-2.5">
              {currentCard.options.map((opt, idx) => {
                const isSelected = selectedOptionIdx === idx;
                const showCorrect = isAnswerVisible && opt.isCorrect;
                const showWrongSelected = isAnswerVisible && isSelected && !opt.isCorrect;

                let containerCls =
                  'bg-white border-slate-200 hover:border-slate-300 hover:bg-slate-50/70';
                let badgeCls = 'bg-slate-100 text-slate-700';

                if (showCorrect) {
                  containerCls = 'bg-emerald-50/80 border-emerald-300';
                  badgeCls = 'bg-emerald-600 text-white';
                } else if (showWrongSelected) {
                  containerCls = 'bg-rose-50/80 border-rose-300';
                  badgeCls = 'bg-rose-600 text-white';
                } else if (isAnswerVisible) {
                  containerCls = 'bg-slate-50/60 border-slate-200';
                } else if (isSelected) {
                  containerCls = 'bg-sky-50 border-sky-300';
                  badgeCls = 'bg-sky-700 text-white';
                }

                return (
                  <button
                    key={`${currentCard.id}_${opt.label}_${idx}`}
                    type="button"
                    onClick={() => {
                      setSelectedOptionIdx(idx);
                      if (!revealed) setRevealed(true);
                    }}
                    className={`w-full text-left border rounded-xl p-3.5 sm:p-4 transition-colors min-h-[48px] ${containerCls}`}
                  >
                    <div className="flex items-start gap-3">
                      <span
                        className={`w-7 h-7 rounded-lg font-mono text-xs font-semibold flex items-center justify-center shrink-0 mt-0.5 ${badgeCls}`}
                      >
                        {showCorrect ? (
                          <Check className="w-4 h-4" />
                        ) : showWrongSelected ? (
                          <X className="w-4 h-4" />
                        ) : (
                          opt.label
                        )}
                      </span>

                      <div className="flex-1 min-w-0">
                        <div className="flex items-start justify-between gap-2">
                          <span className="text-[15px] font-medium text-slate-900 leading-snug">
                            {opt.text}
                          </span>
                          {isAnswerVisible && (
                            <span
                              className={`text-[11px] font-semibold shrink-0 mt-0.5 ${
                                opt.isCorrect
                                  ? 'text-emerald-700'
                                  : showWrongSelected
                                    ? 'text-rose-700'
                                    : 'text-slate-400'
                              }`}
                            >
                              {opt.isCorrect ? 'Correct' : 'Incorrect'}
                            </span>
                          )}
                        </div>

                        {isAnswerVisible && opt.reasoning && (
                          <p className="mt-1.5 text-sm text-slate-600 leading-relaxed">
                            {opt.reasoning}
                          </p>
                        )}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Desktop Action Bar */}
          <div className="hidden md:flex items-center justify-between gap-3 mt-4 bg-white border border-slate-200 rounded-xl p-3">
            <button
              type="button"
              onClick={handleUndo}
              disabled={history.length === 0}
              className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-lg text-xs font-medium text-slate-600 hover:bg-slate-100 disabled:opacity-40 disabled:pointer-events-none min-h-[44px]"
            >
              <Undo2 className="w-4 h-4" />
              <span>Undo (U)</span>
            </button>

            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => commitDecision(false)}
                className="inline-flex items-center gap-2.5 px-5 py-2.5 rounded-xl border border-rose-200 bg-rose-50 text-rose-800 hover:bg-rose-100 font-display text-sm font-semibold transition-colors min-h-[44px]"
              >
                <ArrowLeft className="w-4 h-4" />
                <span>Don&apos;t Know</span>
                <span className="text-xs font-normal text-rose-600">· ~4 cards</span>
              </button>

              {!alwaysShowAnswers && (
                <button
                  type="button"
                  onClick={() => setRevealed((r) => !r)}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 font-display text-sm font-medium transition-colors min-h-[44px]"
                >
                  {revealed ? 'Hide Answer' : 'Reveal Answer'}
                </button>
              )}

              <button
                type="button"
                onClick={() => commitDecision(true)}
                className="inline-flex items-center gap-2.5 px-5 py-2.5 rounded-xl bg-emerald-600 text-white hover:bg-emerald-700 font-display text-sm font-semibold transition-colors min-h-[44px]"
              >
                <span>Know</span>
                <span className="text-xs font-normal text-emerald-100">· {knowLabel}</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>

            <span className="text-xs text-slate-400 font-mono">
              ← / Space / →
            </span>
          </div>

          {/* Mobile Thumb-Zone Action Dock (compact to respect 15% sticky budget) */}
          <div className="md:hidden fixed bottom-0 left-0 right-0 z-30 bg-white/95 backdrop-blur-md border-t border-slate-200 px-3 py-2 pb-safe">
            <div className="flex items-center gap-2 max-w-lg mx-auto">
              <button
                type="button"
                onClick={handleUndo}
                disabled={history.length === 0}
                aria-label="Undo last swipe"
                className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl border border-slate-200 text-slate-600 disabled:opacity-35"
              >
                <Undo2 className="w-4 h-4" />
              </button>

              <button
                type="button"
                onClick={() => commitDecision(false)}
                className="flex-1 min-h-[44px] inline-flex items-center justify-center gap-1.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 font-display text-sm font-semibold active:scale-[0.98] transition-transform"
              >
                <ArrowLeft className="w-4 h-4" />
                <span>Don&apos;t Know</span>
              </button>

              {!alwaysShowAnswers && (
                <button
                  type="button"
                  onClick={() => setRevealed((r) => !r)}
                  aria-label={revealed ? 'Hide answer' : 'Reveal answer'}
                  className="min-w-[44px] min-h-[44px] px-3 inline-flex items-center justify-center rounded-xl border border-slate-200 text-slate-700 text-xs font-medium"
                >
                  {revealed ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              )}

              <button
                type="button"
                onClick={() => commitDecision(true)}
                className="flex-1 min-h-[44px] inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-600 text-white font-display text-sm font-semibold active:scale-[0.98] transition-transform"
              >
                <span>Know</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>
      ) : (
        /* Session Completed / Empty State */
        <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center">
          <div className="w-12 h-12 rounded-full bg-emerald-50 text-emerald-600 flex items-center justify-center mx-auto mb-4">
            <Check className="w-6 h-6" />
          </div>
          <h3 className="font-display text-xl font-bold text-slate-900 mb-2">
            {filteredQuestions.length === 0
              ? 'No questions match this filter'
              : studyMode === 'srs'
                ? 'All due cards reviewed'
                : 'End of deck reached'}
          </h3>
          <p className="text-sm text-slate-600 max-w-md mx-auto mb-6">
            {filteredQuestions.length === 0
              ? 'Try selecting a different chapter or source type above.'
              : `You've cleared every due question in this filter (${masteredCount}/${filteredQuestions.length} mastered). Switch to Browse All to cram again, or reset progress for this chapter.`}
          </p>
          <div className="flex flex-wrap items-center justify-center gap-3">
            {filteredQuestions.length > 0 && studyMode === 'srs' && (
              <button
                type="button"
                onClick={() => onChangeStudyMode('browse')}
                className="px-4 py-2.5 rounded-xl bg-slate-900 text-white text-sm font-medium hover:bg-slate-800 min-h-[44px]"
              >
                Browse All Questions
              </button>
            )}
            {filteredQuestions.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  onResetFilterProgress(filteredQuestions.map((q) => q.id));
                  setShuffleSeed((s) => s + 1);
                }}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-slate-200 bg-white text-slate-700 text-sm font-medium hover:bg-slate-50 min-h-[44px]"
              >
                <RotateCcw className="w-4 h-4" />
                <span>Reset Chapter Progress</span>
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
