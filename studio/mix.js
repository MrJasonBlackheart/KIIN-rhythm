// KIIN / Mix tab: shows the effects of whichever app is open and sends edits to it over the link.
import { mountMix, applyControl, loadMixStyles } from '../shared/mixer-ui/mix-ui.js?v=980d7b2';
import { createMixClient } from '../shared/mixer-ui/link.js?v=980d7b2';

loadMixStyles();
const host = document.querySelector('#mix-host'), nav = document.querySelector('#apps'), status = document.querySelector('#status');
const NAMES = { rhythm: 'Rhythm', harmony: 'Harmony' };
const known = {};
let current = null, mix = null, suppress = false;

let inSuite = false;
try { inSuite = window.parent !== window && !!window.parent.__kiinHost; } catch {}
const client = createMixClient({ onState(app, values) {
  if (inSuite && app !== 'rhythm') return; // the suite's effects live in the Rhythm project
  known[app] = values;
  if (!current) show(app);
  else if (current === app && mix) { suppress = true; mix.setValues(values); suppress = false; }
  renderNav();
} });

function renderNav() {
  nav.replaceChildren(...Object.keys(known).map((app) => {
    const button = document.createElement('button');
    button.type = 'button'; button.textContent = NAMES[app] || app;
    button.setAttribute('aria-pressed', String(app === current));
    button.addEventListener('click', () => show(app));
    return button;
  }));
  status.textContent = current ? `Editing ${NAMES[current]} live.` : 'Looking for open apps…';
}

function show(app) {
  current = app; host.replaceChildren();
  mix = mountMix(host, app);
  mix.setValues(known[app]);
  for (const type of ['input', 'change']) mix.root.addEventListener(type, (event) => {
    if (suppress) return;
    const key = event.target?.dataset?.mixKey;
    if (!key) return;
    const input = mix.controls.get(key);
    client.set(app, key, input.type === 'checkbox' ? input.checked : input.type === 'range' ? Number(input.value) : input.value);
  });
  renderNav();
}

// Apps may open after this tab does; ask again until one answers.
const poll = setInterval(() => { if (current) clearInterval(poll); else client.hello(); }, 1500);
renderNav();
window.kiinMix = { show, known, get mix() { return mix; }, applyControl };
