import type { McqQuestion } from '../types';

/**
 * Strips SRT sequence numbers, timecodes, formatting tags, and adjacent duplicate
 * subtitle lines before sending to Gemini so token usage stays minimal.
 */
export function stripSrtToPlainText(rawSrt: string): string {
  const lines = rawSrt.replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n');
  const cleaned: string[] = [];
  let prevLine = '';

  const timecodeRegex =
    /^\d{1,2}:\d{2}:\d{2}[,.]\d{1,3}\s*-->\s*\d{1,2}:\d{2}:\d{2}[,.]\d{1,3}/;
  const indexOnlyRegex = /^\d+$/;

  for (let i = 0; i < lines.length; i++) {
    const trimmed = lines[i].replace(/<[^>]+>/g, '').trim();
    if (!trimmed) continue;
    if (timecodeRegex.test(trimmed)) continue;

    const nextTrimmed = lines[i + 1]?.trim() || '';
    if (indexOnlyRegex.test(trimmed) && timecodeRegex.test(nextTrimmed)) {
      continue;
    }

    if (trimmed === prevLine) continue;
    cleaned.push(trimmed);
    prevLine = trimmed;
  }

  return cleaned.join('\n');
}

export function chunkCleanedText(text: string, maxChars = 8500): string[] {
  if (text.length <= maxChars) return [text];

  const lines = text.split('\n');
  const chunks: string[] = [];
  let current = '';

  for (const line of lines) {
    if (current.length + line.length + 1 > maxChars && current.length > 0) {
      chunks.push(current);
      current = line;
    } else {
      current = current ? `${current}\n${line}` : line;
    }
  }
  if (current) chunks.push(current);
  return chunks;
}

export function inferMetadataFromFilename(fileName: string): {
  chapter: number;
  sourceType: string;
} {
  const chMatch =
    fileName.match(/(?:ch(?:apter)?\s*[-_.]?\s*)(\d{1,2})/i) ||
    fileName.match(/\b(2[4-8])\b/);
  const chapter = chMatch ? Number(chMatch[1]) : 24;

  const lower = fileName.toLowerCase();
  let sourceType = 'Practice';
  if (lower.includes('pretest') || lower.includes('pre-test') || lower.includes('pre test')) {
    sourceType = 'Pretest';
  } else if (lower.includes('post') && lower.includes('test')) {
    sourceType = 'Post-Test';
  } else if (lower.includes('homework') || /\bhw\b/.test(lower)) {
    sourceType = 'Homework';
  } else if (lower.includes('chapter test') || lower.includes('ch test') || lower.includes('test')) {
    sourceType = 'Chapter Test';
  }

  return { chapter, sourceType };
}

export async function parseSrtTextToMcqs(
  fileName: string,
  rawText: string,
  overrideChapter?: number,
  overrideSourceType?: string
): Promise<McqQuestion[]> {
  const cleanedText = stripSrtToPlainText(rawText);
  if (!cleanedText.trim()) return [];

  const inferred = inferMetadataFromFilename(fileName);
  const chapter = overrideChapter ?? inferred.chapter;
  const sourceType = overrideSourceType ?? inferred.sourceType;
  const fileId = `${fileName.toLowerCase().replace(/[^a-z0-9]+/g, '_')}_${cleanedText.length}`;

  const chunks = chunkCleanedText(cleanedText, 8500);
  const allQuestions: McqQuestion[] = [];

  for (let idx = 0; idx < chunks.length; idx++) {
    const res = await fetch('/api/parse-mcqs', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        fileName,
        cleanedText: chunks[idx],
        defaultChapter: chapter,
        defaultSourceType: sourceType,
      }),
    });

    if (!res.ok) {
      const errBody = await res.json().catch(() => ({}));
      throw new Error(
        (errBody as { error?: string }).error || `Failed to parse ${fileName}`
      );
    }

    const data = (await res.json()) as {
      questions?: Array<Omit<McqQuestion, 'id' | 'fileId' | 'fileName'>>;
    };

    const items = data.questions || [];
    items.forEach((q, qIdx) => {
      if (!q.question || !Array.isArray(q.options) || q.options.length === 0) return;
      allQuestions.push({
        id: `${fileId}_c${idx}_q${qIdx}`,
        fileId,
        fileName,
        chapter: Number(q.chapter) || chapter,
        sourceType: q.sourceType || sourceType,
        question: q.question.trim(),
        options: q.options.map((opt, oIdx) => ({
          label: (opt.label || String.fromCharCode(65 + oIdx)).trim().toUpperCase(),
          text: String(opt.text || '').trim(),
          isCorrect: Boolean(opt.isCorrect),
          reasoning: String(opt.reasoning || '').trim(),
        })),
      });
    });
  }

  return allQuestions;
}
