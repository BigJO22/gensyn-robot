import 'dotenv/config';
import { z } from 'zod';

const MODELS = () =>
  (process.env.LLM_MODELS ??
    'gemini-flash-lite-latest,gemini-3.5-flash-lite,gemini-3.8-flash,gemini-flash-latest')
    .split(',')
    .map(s => s.trim())
    .filter(Boolean);

const REQUEST_TIMEOUT_MS = 25000;
const TOTAL_TIMEOUT_MS = 90000;

type GenerateOptions = {
  maxTokens: number;
  useSearch: boolean;
  jsonMode?: boolean;
};

async function generate(
  prompt: string,
  options: GenerateOptions,
): Promise<string> {
  const apiKey = process.env.LLM_API_KEY;

  if (!apiKey) {
    throw new Error('LLM_API_KEY is missing from your environment.');
  }

  const models = MODELS();

  if (models.length === 0) {
    throw new Error('No AI models configured.');
  }

  const body: any = {
    contents: [
      {
        role: 'user',
        parts: [{ text: prompt }],
      },
    ],
    generationConfig: {
      maxOutputTokens: options.maxTokens,
      ...(options.jsonMode ? { responseMimeType: 'application/json' } : {}),
    },
  };

  if (options.useSearch) {
    body.tools = [{ google_search: {} }];
  }

  const startedAt = Date.now();
  let lastError = 'No model returned a response.';

  for (const model of models) {
    const remaining = TOTAL_TIMEOUT_MS - (Date.now() - startedAt);

    if (remaining <= 0) {
      break;
    }

    try {
      const timeout = Math.min(REQUEST_TIMEOUT_MS, remaining);

      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
        {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            'x-goog-api-key': apiKey,
          },
          body: JSON.stringify(body),
          signal: AbortSignal.timeout(timeout),
        },
      );

      if (!res.ok) {
        const detail = (await res.text()).slice(0, 200);
        lastError = `${model}: HTTP ${res.status} ${detail}`;

        // These errors are unlikely to improve by trying another model.
        if ([400, 401, 403].includes(res.status)) {
          throw new Error(`AI request rejected: ${lastError}`);
        }

        console.log(`  (AI ${res.status} on ${model}, trying next model...)`);
        continue;
      }

      const data: any = await res.json();

      const text = (data.candidates?.[0]?.content?.parts ?? [])
        .map((part: any) => part.text ?? '')
        .join('')
        .trim();

      if (text) {
        return text;
      }

      lastError = `${model}: empty response`;
      console.log(`  (AI returned an empty response from ${model})`);
    } catch (error: any) {
      if (String(error?.message ?? error).startsWith('AI request rejected:')) {
        throw error;
      }

      lastError = `${model}: ${
        error?.name === 'TimeoutError'
          ? 'request timed out'
          : String(error?.message ?? error).slice(0, 150)
      }`;

      console.log(`  (AI ${lastError}, trying next model...)`);
    }
  }

  throw new Error(`AI request failed: ${lastError}`);
}

export async function ask(
  prompt: string,
  maxTokens = 2000,
  useSearch = false,
): Promise<string> {
  return generate(prompt, {
    maxTokens,
    useSearch,
  });
}

export async function askJSON<T>(
  prompt: string,
  schema: z.ZodType<T>,
  useSearch = false,
): Promise<T> {
  const text = await generate(
    prompt + '\n\nReturn a valid JSON object only. Do not include markdown.',
    {
      maxTokens: 4000,
      useSearch,
      jsonMode: true,
    },
  );

  try {
    return schema.parse(JSON.parse(text));
  } catch (error: any) {
    throw new Error(
      `AI returned invalid JSON or data that failed validation: ${error?.message ?? error}`,
    );
  }
}