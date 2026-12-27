import { track, frame, COLORS } from './replay.js';

const PLAY = '<svg width="18" height="20" viewBox="0 0 18 20" fill="currentColor" aria-hidden="true"><path d="M2 1.500 17 10 2 18.500z"/></svg>', PAUSE = '<svg width="16" height="18" fill="currentColor" aria-hidden="true"><rect width="5" height="18" rx="1.500"/><rect x="11" width="5" height="18" rx="1.500"/></svg>';
const calm = matchMedia('(prefers-reduced-motion: reduce)');
const escape = s => s.replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]);
export const LOGO = '<svg width="44" height="32" viewBox="0 0 44 32" aria-hidden="true"><path d="M13 3C3 9 3 23 13 29M31 3c10 6 10 20 0 26" fill="none" stroke="currentColor" stroke-width="6" stroke-linecap="round"/><circle cx="22" cy="16" r="7" fill="currentColor"/></svg>';
export const NOTE = 'Portfolio demo, not a real product. All people and data are invented.';

export function mini(session, length) {
  return track(session).steps.map(s => `<i style="left:${s.start / length * 98}%;width:${s.ms / length * 98}%;--c:${COLORS[s.kind]}"></i>`).join('');
}

export function showLoadError(root) {
  root.innerHTML = '<p style="padding:40px 28px">The sample lessons did not load. Check your connection and reload the page.</p>';
}

export function createPlayer(root) {
  root.innerHTML = `<div class="work"><pre class="code" tabindex="0" aria-label="Code at this moment"></pre><div class="find" aria-live="polite"></div></div>
    <div class="time"><button class="play" type="button"></button><div class="strip"><div class="evs" aria-hidden="true"></div><div class="head"></div><input type="range" min="0" max="1000" aria-label="Replay position"></div></div>`;
  const $ = s => root.querySelector(s), range = $('input'), button = $('.play');
  let current, time = 0, raf = 0, shown = null;

  function draw() {
    $('.code').innerHTML = frame(current.track, time).map(l => `<span class="${l.mark}">${escape(l.text) || ' '}</span>`).join('');
    const at = time / current.track.length;
    $('.head').style.left = `${at * 100}%`;
    range.value = at * 1000;
    range.setAttribute('aria-valuetext', `${(time / 1000).toFixed(1)} of ${(current.track.length / 1000).toFixed(1)} seconds`);
    const done = time >= current.track.length;
    if (shown === done) return;
    shown = done;
    const f = current.finding;
    $('.find').classList.toggle('wait', !done);
    $('.find').innerHTML = done ? `<b>${f.big}</b><p>${f.text}</p><p class="ask">${f.ask}</p>` : '<b>?</b><p>Watch what happens before you judge the result.</p>';
  }
  // Labels that would touch the one before them are left out.
  function declutter() {
    for (const row of ['.ev:not(.low) em', '.ev.low em']) {
      let edge = -Infinity;
      for (const em of root.querySelectorAll(row)) {
        em.hidden = false;
        const r = em.getBoundingClientRect();
        if (r.left < edge) em.hidden = true; else edge = r.right + 6;
      }
    }
  }
  new ResizeObserver(declutter).observe($('.strip'));
  document.fonts.ready.then(declutter);
  function stop() { cancelAnimationFrame(raf); raf = 0; button.innerHTML = PLAY; button.setAttribute('aria-label', 'Play the replay'); }
  function play() {
    stop();
    if (calm.matches) { time = current.track.length; draw(); return; }
    if (time >= current.track.length) time = 0;
    // Every lesson plays in about four seconds, however long it really took.
    const speed = Math.max(1, current.track.length / 4200); let last = performance.now();
    button.innerHTML = PAUSE; button.setAttribute('aria-label', 'Pause the replay');
    raf = requestAnimationFrame(function tick(now) {
      time = Math.min(current.track.length, time + Math.max(0, now - last) * speed); last = now; draw();
      if (time < current.track.length) raf = requestAnimationFrame(tick); else stop();
    });
  }
  button.addEventListener('click', () => raf ? stop() : play());
  range.addEventListener('input', () => { stop(); time = range.value / 1000 * current.track.length; draw(); });

  return {
    show(session, finding, { playing = false } = {}) {
      stop();
      current = { track: track(session), finding };
      current.track.length *= 1.08; // room after the last event
      const { steps, length } = current.track; let last = '';
      $('.evs').innerHTML = steps.map(s => {
        const left = s.start / length * 100, label = s.label === last ? '' : s.label; last = s.label;
        return `<div class="ev${s.kind === 'error' ? ' low' : ''}${left > 88 ? ' end' : ''}" style="left:${left > 99 ? 'calc(100% - 7px)' : `${left}%`};width:${s.ms / length * 100}%;--c:${COLORS[s.kind]}">${label ? `<em>${label}</em>` : ''}</div>`;
      }).join('');
      declutter();
      shown = null; time = playing ? 0 : length; draw();
      if (playing) play();
    },
    stop,
  };
}
