import 'dotenv/config';
import { ask } from '../llm';

// Test 1: GDELT raw reply
const q = 'Switzerland referendum turnout';
const r = await fetch(`https://api.gdeltproject.org/api/v2/doc/doc?query=${encodeURIComponent(q)}&mode=artlist&format=json&maxrecords=5&sort=datedesc&timespan=21d`);
console.log('GDELT status:', r.status);
console.log((await r.text()).slice(0, 400));

// Test 2: AI with Google search (one request)
try {
  const t = await ask(
    'Use Google Search. Give the latest news (with date and source URL) about turnout or polls ' +
    'for the Swiss federal vote of 29 November 2026. Answer in 3 short lines.', 1500, true);
  console.log('\nAI + GOOGLE SEARCH WORKS:\n' + t);
} catch (e) {
  console.log('\nAI + GOOGLE SEARCH FAILED:', String(e).slice(0, 400));
}