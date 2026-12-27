// Turns a recorded session into something you can watch. No DOM access.
import { detectPasteShockwave, detectBackspaceCascade, detectInfiniteLoop, earnsResilientDebugger } from './engine.js';

export const COLORS = { typed: '#a796cf', paste: '#ff9fdc', error: '#ffb020', good: '#4fdc9a', gone: '#ff5a36' };
const seconds = ms => `${+(ms / 1000).toFixed(1)} s`;
const longSeconds = ms => { const s = +(ms / 1000).toFixed(1); return `${s} ${s === 1 ? 'second' : 'seconds'}`; };

// A text_change is stamped when it ends, so it started timeSpentMs earlier.
export function track(session) {
  let code = '', failed = false;
  const steps = session.events.map(e => {
    const step = { end: e.timestamp, ms: e.timeSpentMs || 0, before: code };
    if (e.type === 'execution') {
      step.kind = e.status === 'failed' ? 'error' : 'good';
      step.label = e.status === 'failed' ? 'Error' : 'Passed';
      step.error = e.error;
      step.run = true;
      // Runs keep a snapshot, so an edit that was not recorded still shows up here.
      step.unrecorded = e.codeSnapshot !== code;
      code = e.codeSnapshot;
      failed = e.status === 'failed';
    } else {
      const at = Math.max(0, Math.min(code.length, e.cursorPosition - (e.delta?.length || 0)));
      if (e.action === 'delete_cascade') code = '';
      else code = e.codeSnapshot ?? code.slice(0, at) + e.delta + code.slice(at);
      const pasted = detectPasteShockwave([e]).triggered;
      step.kind = e.action.startsWith('delete') ? 'gone' : pasted ? 'paste' : failed ? 'good' : 'typed';
      step.label = { gone: e.action === 'delete_cascade' ? 'Deleted all' : 'Deleted', paste: `Pasted ${e.delta?.length}`, good: 'Edited', typed: 'Typed' }[step.kind];
    }
    step.after = code;
    return step;
  });
  const typed = steps.filter(s => s.kind === 'typed');
  if (typed.length === 1) typed[0].label = `Typed ${typed[0].after.length - typed[0].before.length}`;
  const zero = Math.min(...steps.map(s => s.end - s.ms));
  steps.forEach(s => { s.end -= zero; s.start = s.end - s.ms; });
  return { steps, length: Math.max(1000, ...steps.map(s => s.end)) };
}

function change(before, after) {
  let head = 0, tail = 0;
  while (head < before.length && head < after.length && before[head] === after[head]) head++;
  while (tail < before.length - head && tail < after.length - head && before.at(-1 - tail) === after.at(-1 - tail)) tail++;
  return { head, tail };
}

// The editor at one moment: every line with the reason it is marked.
export function frame({ steps }, time) {
  let chars = [], old = [], error = null, wiped = false;
  for (const s of steps) {
    if (s.start > time || (s.run && s.end > time)) break;
    if (s.unrecorded) old.push(...toLines(chars, 'error'));
    const { head, tail } = change(s.before, s.after), added = s.after.slice(head, s.after.length - tail);
    const part = s.ms ? Math.min(1, (time - s.start) / s.ms) : 1;
    wiped = s.kind === 'gone' && !s.after;
    if (wiped) break;
    const kind = s.run ? 'typed' : s.kind;
    chars = [...chars.slice(0, head), ...[...added.slice(0, Math.ceil(added.length * part))].map(c => ({ c, kind })), ...(tail ? chars.slice(-tail) : [])];
    error = s.run ? s.error : null;
  }
  const missing = error?.match(/name '(\w+)'/)?.[1];
  let lines = toLines(chars);
  if (wiped) lines = lines.map(l => ({ ...l, mark: 'gone' }));
  if (missing && !wiped) { const hit = lines.find(l => new RegExp(`=.*\\b${missing}\\b|\\(.*\\b${missing}\\b`).test(l.text)); if (hit) hit.mark = 'error'; }
  lines = [...old, ...lines];
  if (error) lines.push({ text: error, mark: 'say' });
  return lines;
}

function toLines(chars, mark) {
  const lines = [{ text: '', mark: '' }];
  for (const { c, kind } of chars) {
    if (c === '\n') { lines.push({ text: '', mark: '' }); continue; }
    const line = lines.at(-1);
    line.text += c;
    if (kind !== 'typed') line.mark = kind;
  }
  if (mark) lines.forEach(l => { l.mark = mark; });
  return lines;
}

// The one thing worth talking about. The rules themselves are in engine.js.
export function finding(session, who = 'You') {
  const events = session.events, paste = detectPasteShockwave(events), wipe = detectBackspaceCascade(events), loop = detectInfiniteLoop(events);
  if (paste.triggered) {
    const before = events.slice(0, events.findIndex(e => detectPasteShockwave([e]).triggered)).filter(e => e.action === 'insert');
    const chars = before.reduce((n, e) => n + e.delta.length, 0), ms = before.reduce((n, e) => n + e.timeSpentMs, 0);
    return { kind: 'paste', big: `${Math.max(1, Math.round(paste.timeSpentMs))} ms`, text: `${paste.charCount} characters arrived at once.${chars ? ` The ${chars} before them took ${longSeconds(ms)} to type.` : ''}`, short: `Pasted ${paste.charCount} characters at once` };
  }
  if (wipe.triggered) return { kind: 'gone', big: seconds(wipe.withinMs), text: `after an error, ${who === 'You' ? 'you' : who} deleted everything.`, short: `Deleted everything ${seconds(wipe.withinMs)} after an error` };
  if (loop.triggered) return { kind: 'error', big: `${loop.executions} runs`, text: `in ${longSeconds(loop.spanMs)}. The code barely changed between them.`, short: `Ran almost the same code ${loop.executions} times` };
  const fail = events.findIndex(e => e.status === 'failed'), fix = events.findIndex((e, i) => i > fail && e.type === 'text_change'), pass = events.findIndex((e, i) => i > fix && e.status === 'success');
  if (fail >= 0 && fix > fail && pass > fix && earnsResilientDebugger(events)) {
    const ms = events[fix].timestamp - events[fail].timestamp;
    return { kind: 'good', big: seconds(ms), text: `from the error to an edit that worked. Nothing was thrown away.`, short: `Fixed the error in ${seconds(ms)}` };
  }
  return null;
}

export const STUDENTS = {
  alice: { name: 'Alice', ask: 'Ask Alice: what is in result after three loops?' },
  kevin: { name: 'Kevin', ask: 'Ask Kevin: which word did the error name?' },
  mia: { name: 'Mia', ask: 'Ask Mia: where does a get its value?' },
  sam: { name: 'Sam', ask: 'Tell Sam: you found the missing start value.' },
};
export async function loadStudents() {
  return Object.fromEntries(await Promise.all(Object.keys(STUDENTS).map(async id => {
    const reply = await fetch(`data/sessions/${id}.json`);
    if (!reply.ok) throw new Error(`${id}: ${reply.status}`);
    return [id, await reply.json()];
  })));
}
