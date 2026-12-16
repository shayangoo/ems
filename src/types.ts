export type SourceType =
  | 'Pretest'
  | 'Homework'
  | 'Post-Test'
  | 'Chapter Test'
  | 'Practice';

export interface McqOption {
  label: string;
  text: string;
  isCorrect: boolean;
  reasoning: string;
}

export interface McqQuestion {
  id: string;
  fileId: string;
  fileName: string;
  chapter: number;
  sourceType: SourceType | string;
  question: string;
  options: McqOption[];
}

export interface SrsCardState {
  reps: number;
  lapses: number;
  intervalMinutes: number;
  dueAt: number;
  lastReviewedAt: number;
}

export interface ParsedFileRecord {
  fileId: string;
  fileName: string;
  questionCount: number;
}

export interface LocalBank {
  files: Record<string, ParsedFileRecord>;
  questions: McqQuestion[];
  updatedAt: number;
}

export type ActiveTab = 'study' | 'bank' | 'manage';
export type StudyMode = 'srs' | 'browse';
