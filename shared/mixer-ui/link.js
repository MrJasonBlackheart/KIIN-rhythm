// Live link between a running app and a KIIN / Mix tab (same browser, same origin).
// BroadcastChannel where available, with a localStorage 'storage' event fallback.
const NAME = 'kiin-mix';
const KEY = 'kiin.mix.message';

function transport(onMessage) {
  if (typeof BroadcastChannel !== 'undefined') {
    const channel = new BroadcastChannel(NAME);
    channel.onmessage = (e) => onMessage(e.data);
    return { post: (m) => channel.postMessage(m), close: () => channel.close() };
  }
  const listener = (e) => { if (e.key === KEY && e.newValue) { try { onMessage(JSON.parse(e.newValue)); } catch { /* ignore */ } } };
  window.addEventListener('storage', listener);
  return {
    post(m) { try { localStorage.setItem(KEY, JSON.stringify({ ...m, nonce: Math.random() })); localStorage.removeItem(KEY); } catch { /* private mode */ } },
    close() { window.removeEventListener('storage', listener); },
  };
}

// In an app: answers 'hello' with its state, applies 'set' requests, and announces its own changes.
export function createAppLink({ app, getValues, apply }) {
  const link = transport((m) => {
    if (!m || m.from !== 'mix') return;
    if (m.t === 'hello') announce();
    else if (m.t === 'set' && m.app === app) { try { apply(m.key, m.value); } catch { /* ignore a bad request */ } }
  });
  function announce() { link.post({ from: 'app', t: 'state', app, values: getValues() }); }
  announce();
  return { announce, close: link.close };
}

// In the Mix tab: learns which apps are open and sends edits to them.
export function createMixClient({ onState }) {
  const link = transport((m) => { if (m && m.from === 'app' && m.t === 'state') onState(m.app, m.values); });
  const hello = () => link.post({ from: 'mix', t: 'hello' });
  hello();
  return { hello, set: (app, key, value) => link.post({ from: 'mix', t: 'set', app, key, value }), close: link.close };
}
