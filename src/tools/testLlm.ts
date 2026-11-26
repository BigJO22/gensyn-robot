import { ask } from '../llm';
console.log('AI says:', await ask('In one short sentence: what is a prediction market?', 1000));