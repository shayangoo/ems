import rawQuestions from './questions.json';
import type { McqQuestion } from '../types';

/**
 * Built-in static question bank for Chapters 24-28 (459 Pearson MCQs).
 * Loads instantaneously with zero sign-in and zero API token usage.
 */
export const PRELOADED_QUESTIONS: McqQuestion[] = rawQuestions as McqQuestion[];
