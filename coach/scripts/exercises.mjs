// Copies the exercise library the member app uses into a slim list for the program builder, so a
// program a coach writes uses exactly the exercise ids the app knows.
import { readFileSync, writeFileSync } from 'node:fs';
const src = JSON.parse(readFileSync(new URL('../../app/src/modules/workouts/data/exercises.json', import.meta.url), 'utf8'));
const out = src.exercises.map((e) => ({ id: e.id, n: e.n, p: e.p[0] ?? '', e: e.e }));
writeFileSync(new URL('../src/data/exercises.json', import.meta.url), JSON.stringify(out));
console.log(`${out.length} exercises`);
