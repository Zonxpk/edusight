import { strict as assert } from 'node:assert';
import { readFileSync } from 'node:fs';
import { track, frame, finding } from './replay.js';
const load = id => JSON.parse(readFileSync(new URL(`../data/sessions/${id}.json`, import.meta.url)));
const text = (id, t = Infinity) => frame(track(load(id)), t).map(l => `${l.mark}|${l.text}`);

assert.equal(finding(load('alice')).big, '2 ms');
assert.match(finding(load('alice')).text, /^139 characters.* The 12 before them took 1\.5 seconds/);
assert.equal(finding(load('kevin'), 'Kevin').big, '1.5 s');
assert.match(finding(load('mia')).text, /^in 35 seconds/);
assert.equal(finding(load('sam')).kind, 'good');
assert.equal(finding({ events: load('sam').events.slice(0, 2) }), null);

assert.equal(text('alice')[0], '|def solve():');
assert.ok(text('alice').slice(1).every(l => l.startsWith('paste|')));
assert.deepEqual(text('mia'), ['error|print(a + b)', 'error|print(a - b)', 'error|print(a * b)', "say|NameError: name 'a' is not defined"]);
assert.deepEqual(text('kevin'), ['gone|for i in range(10):', 'gone|    x = y + 1', "say|NameError: name 'y' is not defined"]);
assert.deepEqual(text('sam'), ['good|total = 0', '|for i in range(10):', '|    print(i)', '|    total = total + i', '|print(total)']);
assert.deepEqual(text('sam', 700), ['|for i in r']);
const wobble = track(load('sam'));
assert.ok(wobble.steps.every((s, i) => !i || s.start >= wobble.steps[i - 1].end), 'steps never overlap');
console.log('replay.test.js: all assertions passed');
