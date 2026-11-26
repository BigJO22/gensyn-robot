import 'dotenv/config';

const res = await fetch('https://generativelanguage.googleapis.com/v1beta/models?pageSize=200', {
  headers: { 'x-goog-api-key': process.env.LLM_API_KEY! },
});
const data: any = await res.json();
if (!data.models) { console.log(data); process.exit(1); }

const usable = data.models
  .filter((m: any) => m.supportedGenerationMethods?.includes('generateContent'))
  .map((m: any) => m.name.replace('models/', ''));

console.log('MODELS YOU CAN USE:\n' + usable.join('\n'));