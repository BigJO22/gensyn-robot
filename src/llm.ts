import 'dotenv/config';
import { z } from 'zod';

// Tries these models in order. If one is busy, slow or retired, it moves to the next.
const MODELS = () =>
  (process.env.LLM_MODELS ?? 'gemini-flash-lite-latest,gemini-3.5-flash-lite,gemini-3.8-flash,gemini-flash-latest')
    .split(',').map(s => s.trim()).filter(Boolean);

const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));

export async function ask(prompt: string, maxTokens = 2000, useSearch = false): Promise<string> {
  const body: any = {
    contents: [{ role: 'user', parts: [{ text: prompt }] }],
    generationConfig: { maxOutputTokens: maxTokens },
  };
  if (useSearch) body.tools = [{ google_search: {} }];

  let lastError = '';
  for (let round = 0; round < 3; round++) {
    for (const model of MODELS()) {
      try {
        const res = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
          {
            method: 'POST',
            headers: { 'content-type': 'application/json', 'x-goog-api-key': process.env.LLM_API_KEY! },
            body: JSON.stringify(body),
            signal: AbortSignal.timeout(60000), // give up after 60 seconds
          },
        );
        if (res.ok) {
          const data: any = await res.json();
          const text = (data.candidates?.[0]?.content?.parts ?? []).map((p: any) => p.text ?? '').join('');
          if (text) return text;
          lastError = `${model}: empty answer`;
          continue;
        }
        lastError = `${model}: ${res.status} ${(await res.text()).slice(0, 200)}`;
        if (![404, 429, 500, 503].includes(res.status)) throw new Error(`AI error ${lastError}`);
        console.log(`  (AI ${res.status} on ${model}, trying next...)`);
      } catch (e: any) {
        if (String(e?.message ?? e).startsWith('AI error')) throw e;
        lastError = `${model}: ${e?.name === 'TimeoutError' ? 'timed out' : String(e).slice(0, 120)}`;
        console.log(`  (AI ${lastError}, trying next...)`);
      }
    }
    await sleep(5000 * (round + 1));
  }
  throw new Error(`AI error after retries: ${lastError}`);
}

export async function askJSON<T>(prompt: string, schema: z.ZodType<T>, useSearch = false): Promise<T> {
  const text = await ask(prompt + '\n\nReply with ONLY the JSON object, nothing else.', 4000, useSearch);
  const json = text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1);
  return schema.parse(JSON.parse(json));
}