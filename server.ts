import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import { GoogleGenAI } from '@google/genai';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const isProd = process.env.NODE_ENV === 'production';

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
});

const MCQ_RESPONSE_SCHEMA = {
  type: 'object',
  properties: {
    questions: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          chapter: {
            type: 'integer',
            description: 'Chapter number (e.g. 24, 25, 26, 27, 28). Infer from filename or text.',
          },
          sourceType: {
            type: 'string',
            description: 'One of: Pretest, Homework, Post-Test, Chapter Test, Practice.',
          },
          question: {
            type: 'string',
            description: 'The complete multiple-choice question prompt.',
          },
          options: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                label: { type: 'string', description: 'Option letter such as A, B, C, or D.' },
                text: { type: 'string', description: 'Exact text of the answer choice.' },
                isCorrect: { type: 'boolean', description: 'True if this option is the correct answer.' },
                reasoning: {
                  type: 'string',
                  description: 'Brief 1-sentence explanation (max 18 words) of why this choice is correct or incorrect.',
                },
              },
              required: ['label', 'text', 'isCorrect', 'reasoning'],
            },
          },
        },
        required: ['chapter', 'sourceType', 'question', 'options'],
      },
    },
  },
  required: ['questions'],
};

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '4mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  app.post('/api/parse-mcqs', async (req, res) => {
    try {
      if (!process.env.GEMINI_API_KEY) {
        return res.status(500).json({
          error: 'GEMINI_API_KEY is not configured on the server.',
        });
      }

      const { fileName, cleanedText, defaultChapter, defaultSourceType } = req.body as {
        fileName?: string;
        cleanedText?: string;
        defaultChapter?: number;
        defaultSourceType?: string;
      };

      if (!cleanedText || typeof cleanedText !== 'string' || !cleanedText.trim()) {
        return res.status(400).json({ error: 'Missing cleanedText payload.' });
      }

      const systemInstruction =
        'You extract EMS multiple-choice questions from cleaned Pearson transcript/text files into structured JSON. ' +
        'Preserve the exact question stem and every answer choice verbatim where possible. ' +
        'Ensure exactly one option has isCorrect=true (unless text explicitly indicates multiple correct). ' +
        'For EVERY option, provide a crisp, medically accurate 1-sentence reasoning (under 18 words) explaining why it is correct or incorrect. ' +
        'Use minimal words and ignore filler narration unrelated to questions.';

      const prompt = [
        `File: ${fileName || 'unknown.srt'}`,
        defaultChapter ? `Likely Chapter: ${defaultChapter}` : '',
        defaultSourceType ? `Likely Source Type: ${defaultSourceType}` : '',
        'Extract all complete multiple-choice questions below:',
        '',
        cleanedText,
      ]
        .filter(Boolean)
        .join('\n');

      const interaction = await ai.interactions.create({
        model: 'gemini-4-hydrogen',
        input: prompt,
        system_instruction: systemInstruction,
        generation_config: {
          thinking_level: 'low',
        },
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: MCQ_RESPONSE_SCHEMA,
        },
        store: false,
      });

      const rawOutput = interaction.output_text?.trim() || '{"questions":[]}';
      let parsed: { questions?: unknown[] };
      try {
        parsed = JSON.parse(rawOutput);
      } catch {
        // Attempt to strip markdown fences if model included them
        const cleanedJson = rawOutput.replace(/^```json\s*/i, '').replace(/```$/i, '').trim();
        parsed = JSON.parse(cleanedJson);
      }

      const questions = Array.isArray(parsed.questions) ? parsed.questions : [];
      return res.json({ questions });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Failed to parse MCQ file.';
      console.error('Error in /api/parse-mcqs:', err);
      return res.status(500).json({ error: message });
    }
  });

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false, ws: false },
      appType: 'spa',
      plugins: [
        {
          name: 'disable-vite-client-ws',
          transform(code, id) {
            const cleanId = id.split('?')[0];
            if (cleanId.endsWith('/vite/dist/client/client.mjs')) {
              return code.replace(
                'transport.connect(createHMRHandler(handleMessage));',
                '/* HMR WebSocket disabled */',
              );
            }
          },
        },
      ],
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server listening on http://localhost:${PORT}`);
  });
}

startServer();
