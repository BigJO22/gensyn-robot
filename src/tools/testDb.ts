import { db } from '../db';
const row = db.prepare('SELECT count(*) AS n FROM markets').get();
console.log('Database OK. Markets saved so far:', row);