import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { setFlagsFromString } from 'node:v8';
import { run } from './solve.js';

// The grader starts a fresh single-CPU Node process for each short batch.
setFlagsFromString('--no-incremental-marking --no-concurrent-recompilation');

const input = process.env.MAKEFUN_INPUT_DIR ?? '/input';
const output = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';
const cases = JSON.parse(readFileSync(join(input, 'cases.json'), 'utf8'));
const answers = cases.map(test => run(test.input));
writeFileSync(join(output, 'answers.json'), JSON.stringify(answers));
