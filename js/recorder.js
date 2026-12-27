// Records typing in a textarea in the same shape as the sample sessions.
const PAUSE = 900;

export function createRecorder(box, onChange) {
  let events = [], open = null, before = '', started = 0, lastRun = 0;
  const reset = () => { events = []; open = null; before = box.value; lastRun = 0; };
  box.addEventListener('beforeinput', () => { started = performance.now(); before = box.value; });
  box.addEventListener('input', e => {
    const now = performance.now(), took = started ? now - started : 0, code = box.value, grew = code.length - before.length;
    const sudden = e.inputType === 'insertFromPaste' || e.inputType === 'insertFromDrop' || grew > 40;
    const wiped = !code && before, fix = lastRun && !sudden && !wiped;
    const action = wiped ? 'delete_cascade' : sudden ? 'paste' : fix || open?.fix && now - open.last < PAUSE ? 'insert' : grew < 0 ? 'delete' : 'insert';
    const added = grew > 0 ? code.slice(box.selectionStart - grew, box.selectionStart) : '';
    if (open && !sudden && open.action === action && action !== 'delete_cascade' && now - open.last < PAUSE) {
      open.delta += added; open.timestamp = open.last = now; open.codeSnapshot = code; open.timeSpentMs = now - open.start;
    } else {
      // After a failed run, reading the error is part of the edit.
      const start = fix ? lastRun : now - took;
      open = { type: 'text_change', action, delta: added, timestamp: now, codeSnapshot: code, timeSpentMs: now - start, start, last: now, fix };
      events.push(open);
    }
    lastRun = started = 0;
    onChange(events.length);
  });
  return {
    reset,
    ran(ok, error) { const now = performance.now(); events.push({ type: 'execution', status: ok ? 'success' : 'failed', error, codeSnapshot: box.value, timestamp: now }); open = null; lastRun = ok ? 0 : now; onChange(events.length); },
    session: () => ({ events: events.map(e => ({ ...e })) }),
  };
}

// Runs the visitor's own code in a worker, so an endless loop cannot freeze the page.
export function run(code, check) {
  return new Promise(done => {
    const url = URL.createObjectURL(new Blob([`onmessage=e=>{try{const f=new Function(e.data.code+'\\n;return '+e.data.name);const got=f()(...e.data.args);postMessage({got:JSON.stringify(got)})}catch(x){postMessage({error:x.name+': '+x.message})}}`], { type: 'text/javascript' }));
    const worker = new Worker(url), end = r => { clearTimeout(timer); worker.terminate(); URL.revokeObjectURL(url); done(r); };
    const timer = setTimeout(() => end({ ok: false, error: 'Stopped: it ran for more than 1 second' }), 1000);
    worker.onmessage = ({ data }) => { const want = JSON.stringify(check.want); end(data.error ? { ok: false, error: data.error } : data.got === want ? { ok: true } : { ok: false, error: `Expected ${want}, got ${data.got ?? 'nothing'}` }); };
    worker.onerror = e => { e.preventDefault(); end({ ok: false, error: e.message || 'It could not run' }); };
    worker.postMessage({ code, name: check.name, args: check.args });
  });
}
