import React, { useMemo, useState } from 'react';
import { Check, ChevronDown, ChevronUp, Play, Search } from 'lucide-react';
import type { McqQuestion, SrsCardState } from '../types';

interface QuestionBankListProps {
  questions: McqQuestion[];
  srsMap: Record<string, SrsCardState>;
  selectedChapter: number | 'all';
  onSelectChapter: (chapter: number | 'all') => void;
  onJumpToCard: (questionId: string) => void;
}

export const QuestionBankList: React.FC<QuestionBankListProps> = ({
  questions,
  srsMap,
  selectedChapter,
  onSelectChapter,
  onJumpToCard,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [sourceFilter, setSourceFilter] = useState('all');
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});
  const [expandAll, setExpandAll] = useState(false);

  const availableChapters = useMemo(() => {
    const set = new Set<number>();
    questions.forEach((q) => set.add(q.chapter));
    return Array.from(set).sort((a, b) => a - b);
  }, [questions]);

  const availableSources = useMemo(() => {
    const set = new Set<string>();
    questions.forEach((q) => set.add(q.sourceType));
    return Array.from(set).sort();
  }, [questions]);

  const filtered = useMemo(() => {
    const qLower = searchQuery.trim().toLowerCase();
    return questions.filter((q) => {
      if (selectedChapter !== 'all' && q.chapter !== selectedChapter) return false;
      if (sourceFilter !== 'all' && q.sourceType !== sourceFilter) return false;
      if (!qLower) return true;
      if (q.question.toLowerCase().includes(qLower)) return true;
      return q.options.some(
        (opt) =>
          opt.text.toLowerCase().includes(qLower) ||
          opt.reasoning.toLowerCase().includes(qLower)
      );
    });
  }, [questions, selectedChapter, sourceFilter, searchQuery]);

  const toggleExpand = (id: string) => {
    setExpandedIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  return (
    <div className="flex flex-col gap-4 pb-8">
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-1 overflow-x-auto max-w-full">
            <button
              type="button"
              onClick={() => onSelectChapter('all')}
              className={`px-3 py-1.5 text-xs font-medium rounded-lg whitespace-nowrap shrink-0 min-h-[36px] ${
                selectedChapter === 'all'
                  ? 'bg-slate-900 text-white'
                  : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              All ({questions.length})
            </button>
            {availableChapters.map((ch) => (
              <button
                key={ch}
                type="button"
                onClick={() => onSelectChapter(ch)}
                className={`px-3 py-1.5 text-xs font-medium rounded-lg whitespace-nowrap shrink-0 min-h-[36px] ${
                  selectedChapter === ch
                    ? 'bg-slate-900 text-white'
                    : 'text-slate-600 hover:bg-slate-100'
                }`}
              >
                Ch {ch}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => setExpandAll((e) => !e)}
            className="text-xs font-medium text-sky-700 hover:text-sky-900 whitespace-nowrap shrink-0 px-2 py-1"
          >
            {expandAll ? 'Collapse All Answers' : 'Expand All Answers'}
          </button>
        </div>

        <div className="flex flex-col sm:flex-row gap-2.5">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search question text, choices, or reasonings..."
              className="w-full pl-9 pr-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-sky-500 min-h-[40px]"
            />
          </div>

          <select
            value={sourceFilter}
            onChange={(e) => setSourceFilter(e.target.value)}
            aria-label="Filter by test type"
            className="px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg text-slate-700 focus:outline-none focus:border-sky-500 min-h-[40px]"
          >
            <option value="all">All Types</option>
            {availableSources.map((src) => (
              <option key={src} value={src}>
                {src}
              </option>
            ))}
          </select>
        </div>

        <div className="text-xs font-mono tabular-nums text-slate-500">
          Showing {filtered.length} of {questions.length} questions
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-8 text-center text-sm text-slate-500">
          No questions match your search or chapter filter.
        </div>
      ) : (
        <div className="flex flex-col gap-3">
          {filtered.map((q, index) => {
            const isOpen = expandAll || Boolean(expandedIds[q.id]);
            const srs = srsMap[q.id];
            const statusText = !srs
              ? 'New'
              : srs.reps >= 2
                ? 'Mastered'
                : srs.reps === 1
                  ? 'Review'
                  : 'Re-learning';

            return (
              <div
                key={q.id}
                className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5"
              >
                <div className="flex items-start justify-between gap-3">
                  <button
                    type="button"
                    onClick={() => toggleExpand(q.id)}
                    className="flex-1 text-left"
                  >
                    <div className="flex items-center gap-2 text-xs text-slate-500 mb-1.5 flex-wrap">
                      <span className="font-mono tabular-nums text-slate-400">
                        #{index + 1}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="font-medium text-slate-700">
                        Chapter {q.chapter}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{q.sourceType}</span>
                      <span aria-hidden="true">·</span>
                      <span>{statusText}</span>
                    </div>
                    <p className="text-[15px] font-medium text-slate-900 leading-snug">
                      {q.question}
                    </p>
                  </button>

                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => onJumpToCard(q.id)}
                      title="Study this card"
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium text-sky-700 hover:bg-sky-50 min-h-[36px]"
                    >
                      <Play className="w-3.5 h-3.5" />
                      <span className="hidden sm:inline">Study</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => toggleExpand(q.id)}
                      aria-label={isOpen ? 'Hide options' : 'Show options'}
                      className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100"
                    >
                      {isOpen ? (
                        <ChevronUp className="w-4 h-4" />
                      ) : (
                        <ChevronDown className="w-4 h-4" />
                      )}
                    </button>
                  </div>
                </div>

                {isOpen && (
                  <div className="mt-4 pt-3 border-t border-slate-100 flex flex-col gap-2">
                    {q.options.map((opt, idx) => (
                      <div
                        key={`${q.id}_bank_${idx}`}
                        className={`rounded-lg border p-3 ${
                          opt.isCorrect
                            ? 'bg-emerald-50/70 border-emerald-200'
                            : 'bg-slate-50/60 border-slate-200'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex items-start gap-2.5">
                            <span
                              className={`w-6 h-6 rounded-md font-mono text-xs font-semibold flex items-center justify-center shrink-0 ${
                                opt.isCorrect
                                  ? 'bg-emerald-600 text-white'
                                  : 'bg-slate-200 text-slate-700'
                              }`}
                            >
                              {opt.isCorrect ? (
                                <Check className="w-3.5 h-3.5" />
                              ) : (
                                opt.label
                              )}
                            </span>
                            <span className="text-sm font-medium text-slate-900">
                              {opt.text}
                            </span>
                          </div>
                          <span
                            className={`text-[11px] font-semibold shrink-0 ${
                              opt.isCorrect ? 'text-emerald-700' : 'text-slate-400'
                            }`}
                          >
                            {opt.isCorrect ? 'Correct' : 'Incorrect'}
                          </span>
                        </div>
                        {opt.reasoning && (
                          <p className="mt-1.5 pl-8 text-xs text-slate-600 leading-relaxed">
                            {opt.reasoning}
                          </p>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
