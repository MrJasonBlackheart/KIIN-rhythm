import { createState, projectJSON } from '../core.js?v=e18144a';
import { MidiOutput } from '../midi.js?v=e18144a';

export async function runInterfaceTests(frame) {
  const win = frame.contentWindow, doc = win.document, results = [];
  const $ = selector => doc.querySelector(selector);
  const check = (name, value, detail) => {
    results.push({ name, passed: Boolean(value), ...(!value && detail ? { error: JSON.stringify(detail) } : {}) });
    if (!value) throw new Error(name);
  };
  const wait = async predicate => {
    for (let i = 0; i < 160; i++) {
      if (predicate()) return;
      await new Promise(resolve => setTimeout(resolve, 25));
    }
    throw new Error(`Timed out: ${$('#message').textContent}`);
  };
  const settle = () => new Promise(resolve => setTimeout(resolve, 50));
  const change = (element, value) => { element.value = value; element.dispatchEvent(new win.Event('change', { bubbles: true })); };
  const rows = [...doc.querySelectorAll('.track')];
  const oldURL = win.URL.createObjectURL, oldClick = win.HTMLAnchorElement.prototype.click;
  const oldRequest = Object.getOwnPropertyDescriptor(win.navigator, 'requestMIDIAccess');
  let blob;
  win.URL.createObjectURL = value => { blob = value; return oldURL.call(win.URL, value); };
  win.HTMLAnchorElement.prototype.click = function () { if (!this.download) oldClick.call(this); };
  const canon = value => JSON.stringify(value, (key, v) => v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : 1))) : v);
  const snapshot = async () => { $('#save-project').click(); return JSON.parse(await blob.text()); };
  const open = async project => {
    const data = new win.DataTransfer();
    data.items.add(new win.File([JSON.stringify(project)], 'interface.json', { type: 'application/json' }));
    $('#project-file').files = data.files;
    $('#project-file').dispatchEvent(new win.Event('change', { bubbles: true }));
    await wait(() => !$('#project-file').disabled && $('#message').textContent.startsWith('Project opened'));
  };
  const protectedSource = (popup, source) => {
    const p = popup.getBoundingClientRect(), s = source.getBoundingClientRect();
    return p.width > 0 && p.left >= 7 && p.top >= 7 && p.right <= win.innerWidth - 7 && p.bottom <= win.innerHeight - 7
      && (p.bottom <= s.top - 7 || p.top >= s.bottom + 7 || p.right <= s.left - 7 || p.left >= s.right + 7)
      && s.top >= 7 && s.bottom <= win.innerHeight - 7 && s.right > 8 && s.left < win.innerWidth - 8;
  };
  try {
    const initial = createState(() => 0.5);
    initial.locked = false; initial.tracks[0].bars = 2;
    initial.tracks[0].notes = [
      { id: 'white-soft', time: 0, pitch: 36, velocity: 1, duration: 0.5 },
      { id: 'white-medium', time: 1, pitch: 36, velocity: 64, duration: 0.5 },
      { id: 'white-loud', time: 3.8, pitch: 36, velocity: 127, duration: 4 },
    ];
    await open(JSON.parse(projectJSON(initial)));
    const white = () => [...rows[0].querySelectorAll('.note-body')].every(body => win.getComputedStyle(body).color === 'rgb(255, 255, 255)');
    check('Soft, medium and loud pitch labels are white without overriding velocity shading', white()
      && new Set([...rows[0].querySelectorAll('.note-body')].map(body => win.getComputedStyle(body).backgroundColor)).size === 3);
    for (const note of rows[0].querySelectorAll('.note-block')) note.classList.add('selected');
    rows[0].querySelector('.note-body').focus();
    rows[0].querySelector('.step').classList.add('current');
    check('Selected, focused and playback pitch labels stay white', white());
    rows[0].querySelector(`.bar-square[data-bar="${1}"]`).click();
    check('Continuation pitch labels remain white', !!rows[0].querySelector('.continues-left') && white());
    rows[0].querySelector(`.bar-square[data-bar="${0}"]`).click();
    for (const [width, height] of [[1280, 900], [390, 844], [390, 320]]) {
      frame.style.width = `${width}px`; frame.style.height = `${height}px`;
      await settle();
      for (const index of [0, 3, 7]) {
        const name = rows[index].querySelector('.voice-name');
        $('.controller-editor').open = false;
        name.scrollIntoView({ block: 'center', inline: 'nearest' });
        name.click(); await settle();
        check(`Track ${index + 1} popup protects the full row at ${width}x${height}`, protectedSource($('#track-popover'), rows[index]));
        $('.controller-editor').open = true; await settle();
        check(`Expanded MIDI protects track ${index + 1} at ${width}x${height}`, protectedSource($('#track-popover'), rows[index]));
        win.scrollBy(0, 12); await settle();
        check(`Scrolling repositions without obscuring track ${index + 1} at ${width}x${height}`, !$('#track-popover').hidden && protectedSource($('#track-popover'), rows[index]));
        win.dispatchEvent(new win.KeyboardEvent('keydown', { key: 'Escape' }));
        check(`Track ${index + 1} Escape returns focus at ${width}x${height}`, $('#track-popover').hidden && doc.activeElement === name);
        const note = rows[index].querySelector('.note-body');
        note.scrollIntoView({ block: 'center', inline: 'nearest' });
        note.dispatchEvent(new win.KeyboardEvent('keydown', { key: 'ContextMenu', bubbles: true }));
        await settle();
        check(`Note popup leaves its source visible at track ${index + 1}, ${width}x${height}`, protectedSource($('#note-popover'), note.closest('.note-block')));
        const swing = $('#swing'); swing.value = '50'; swing.dispatchEvent(new win.Event('input', { bubbles: true }));
        await settle();
        const displaced = $(`.note-body[data-note-id="${note.dataset.noteId}"]`);
        check(`Groove reflow preserves nonoverlap at track ${index + 1}, ${width}x${height}`, !$('#note-popover').hidden && displaced
          && $('#context-notes').value === note.dataset.noteId && protectedSource($('#note-popover'), displaced.closest('.note-block')),
        { hidden: $('#note-popover').hidden, note: displaced?.getBoundingClientRect().toJSON(), popup: $('#note-popover').getBoundingClientRect().toJSON() });
        $('#close-note').click();
      }
    }
    frame.style.width = '1280px'; frame.style.height = '900px'; win.scrollTo(0, 0); await settle();
    Object.defineProperty(win.navigator, 'requestMIDIAccess', { configurable: true, value: async () => { throw new win.DOMException('Permission denied', 'NotAllowedError'); } });
    $('#midi-learn').click(); await wait(() => !$('#midi-learn').disabled);
    check('MIDI icon sits left of the cog in the top bar; denied input permission is explicit, never a fake connection',
      $('#midi-learn').nextElementSibling === $('#settings') && !$('#midi-learn').closest('#settings-menu') && $('#message').classList.contains('error')
      && $('#message').textContent.includes('NotAllowedError') && $('#midi-input-status').textContent.includes('permission was denied'));
    $('#midi-learn').click();
    class Port extends win.EventTarget {
      constructor() { super(); Object.assign(this, { id: 'keys', name: 'Keys', type: 'input', state: 'connected', handlers: new Set(), opened: 0 }); }
      open() { this.opened++; return Promise.resolve(this); }
      addEventListener(type, handler, options) { if (type === 'midimessage') this.handlers.add(handler); super.addEventListener(type, handler, options); }
      removeEventListener(type, handler, options) { if (type === 'midimessage') this.handlers.delete(handler); super.removeEventListener(type, handler, options); }
    }
    const input = new Port(), access = new win.EventTarget(), requests = [];
    let grant;
    access.inputs = new Map([[input.id, input]]); access.outputs = new Map();
    Object.defineProperty(win.navigator, 'requestMIDIAccess', { configurable: true, value: options => { requests.push(options); return new Promise(resolve => { grant = resolve; }); } });
    const send = (data, port = input) => {
      const event = new win.Event('midimessage');
      Object.defineProperty(event, 'data', { value: new Uint8Array(data) }); port.dispatchEvent(event);
    };
    const overlay = target => $(`[data-midi-target="${target}"] .midi-map-arm`);
    const unmap = target => $(`[data-midi-target="${target}"] .midi-unmap`);
    $('#midi-learn').click(); win.dispatchEvent(new win.Event('pagehide')); grant(access);
    await wait(() => !$('#midi-learn').disabled);
    check('Permission completing after teardown attaches no input handlers or active Learn state', input.handlers.size === 0
      && $('#midi-learn').getAttribute('aria-pressed') === 'false');
    win.dispatchEvent(new win.Event('pageshow'));
    $('#midi-learn').click(); await wait(() => !$('#midi-learn').disabled);
    check('Learn overlays cover only 75 supported controls and request no SysEx', doc.querySelectorAll('.midi-map-arm:not([hidden])').length === 75
      && !$('#save-project').closest('.midi-map-host') && !$('#randomize').closest('.midi-map-host') && requests.length === 1 && requests[0].sysex === false);
    const beforeArm = (await snapshot()).state;
    overlay('swing').click();
    check('Unmapped overlays show no text; mapped overlays show only the number', overlay('humanize').textContent === '' && overlay('swing').textContent === '');
    check('Arming changes no musical settings or notes', JSON.stringify((await snapshot()).state) === JSON.stringify(beforeArm)
      && overlay('swing').getAttribute('aria-pressed') === 'true');
    send([0xb1, 21, 64]);
    check('A learned CC uses its real channel/raw value and scales through the ordinary Swing path', $('#swing').value === '30'
      && overlay('swing').textContent === '' && overlay('swing').classList.contains('mapped') && overlay('swing').getAttribute('aria-label').includes('Keys, channel 2'));
    check('Inputs are opened explicitly, listed by name, and the live last-message line shows what arrived',
      input.opened >= 1 && $('#midi-input-status').textContent.includes('Keys') && $('#midi-last').textContent.includes('CC 21 = 64 ch 2'));
    send([0xf8]); send([0xfe]);
    check('Clock and active sensing never replace the last message', $('#midi-last').textContent.includes('CC 21 = 64 ch 2'));
    send([0xe0, 0, 64]);
    check('Unmappable messages (pitch bend) are shown, not silently swallowed', $('#midi-last').textContent.includes('pitch bend') && $('#midi-last').textContent.includes('not mappable'));
    send([0xc0, 5]);
    check('Two-byte messages (program change) are shown too', $('#midi-last').textContent.includes('program change 5'));
    const overlayStyle = win.getComputedStyle(overlay('swing')), alpha = overlayStyle.backgroundColor.match(/[\d.]+/g);
    check('Mapping overlays are semi-transparent', Number(alpha[3]) > 0 && Number(alpha[3]) < 0.6, overlayStyle.backgroundColor);
    overlay('track:kick:reverb').click(); send([0xb0, 7, 127]);
    check('CC learning independently controls the actual track send', (await snapshot()).state.tracks[0].reverb === 100
      && (await snapshot()).state.tracks[1].reverb === 0);
    overlay('track:kick:mute').click(); send([0x90, 60, 90]);
    check('Learning an action never executes it', rows[0].querySelector('.track-mute').getAttribute('aria-pressed') === 'false');
    send([0x80, 60, 0]); send([0x90, 60, 90]); send([0x90, 60, 80]); send([0x80, 60, 0]);
    check('Note action fires once per press, not on repeat or release', rows[0].querySelector('.track-mute').getAttribute('aria-pressed') === 'true');
    send([0x90, 60, 90]); send([0x80, 60, 0]);
    overlay('track:kick:solo').click(); send([0xb0, 9, 127]); send([0xb0, 9, 127]);
    check('Learning or repeating a high action CC does not toggle the action', rows[0].querySelector('.track-solo').getAttribute('aria-pressed') === 'false');
    send([0xb0, 9, 0]); send([0xb0, 9, 127]); send([0xb0, 9, 100]); send([0xb0, 9, 0]);
    check('Action CC toggles only on its low-to-high threshold edge', rows[0].querySelector('.track-solo').getAttribute('aria-pressed') === 'true');
    send([0xb0, 9, 127]); send([0xb0, 9, 0]);
    overlay('tempo').click(); send([0xb3, 18, 0]);
    check('MIDI tempo scaling reaches the exact minimum', $('#tempo').value === '40' && (await snapshot()).state.tempo === 40);
    send([0xb3, 18, 127]);
    check('MIDI tempo scaling reaches the exact maximum', $('#tempo').value === '240' && (await snapshot()).state.tempo === 240);
    overlay('delayTime').click(); send([0xb0, 19, 0]);
    check('Shared delay mapping respects its nonzero minimum and real step', $('#delayTime').value === '0.05');
    send([0xb0, 19, 64]);
    check('Shared delay CC scales to a valid exact UI step', $('#delayTime').value === '0.53' && (await snapshot()).state.effects.delayTime === 0.53);
    overlay('reverbDecay').click(); send([0xb0, 20, 127]);
    overlay('delayFeedback').click(); send([0xb0, 22, 127]);
    check('Global effect mappings update the same persisted audio parameters as manual controls',
      (await snapshot()).state.effects.reverbDecay === 5 && (await snapshot()).state.effects.delayFeedback === 0.8);
    $('#midi-learn').click(); send([0xb0, 7, 32]); send([0xb1, 21, 127]);
    check('Mappings remain active with overlays hidden', !doc.querySelector('.midi-map-arm:not([hidden])')
      && (await snapshot()).state.tracks[0].reverb === 25 && $('#swing').value === '60');
    const saved = await snapshot();
    await open(saved);
    check('Project mappings round-trip without restoring Learn or re-requesting permission', saved.version === 11
      && canon((await snapshot()).state) === canon(saved.state) && $('#midi-learn').getAttribute('aria-pressed') === 'false' && requests.length === 1);
    $('#midi-learn').click(); await wait(() => !$('#midi-learn').disabled);
    overlay('track:snare:delay').click(); send([0xb0, 7, 64]);
    check('Source conflicts explicitly reassign one binding instead of multiplying it', $('#message').textContent.includes('reassigned from Kick reverb')
      && !(await snapshot()).state.midiBindings.some(binding => binding.target === 'track:kick:reverb') && (await snapshot()).state.tracks[0].reverb === 25);
    overlay('track:snare:delay').click(); send([0xb0, 8, 0]); send([0xb0, 7, 127]);
    check('Relearning disconnects the previous physical control', (await snapshot()).state.tracks[1].delay === 0);
    send([0xb0, 8, 127]); unmap('track:snare:delay').click(); send([0xb0, 8, 0]);
    check('Unmap leaves the app value intact and stops its binding', (await snapshot()).state.tracks[1].delay === 100
      && !(await snapshot()).state.midiBindings.some(binding => binding.target === 'track:snare:delay'));
    input.state = 'disconnected'; access.dispatchEvent(new win.Event('statechange'));
    check('Input disconnect is explicit and retains saved bindings', $('#message').textContent.includes('disconnected') && input.handlers.size === 0
      && (await snapshot()).state.midiBindings.some(binding => binding.target === 'swing'));
    const replacement = new Port(); access.inputs.set(replacement.id, replacement);
    for (let i = 0; i < 3; i++) access.dispatchEvent(new win.Event('statechange'));
    send([0xb1, 21, 0], replacement);
    check('Reconnect attaches exactly once and restores the original mapping', replacement.handlers.size === 1 && $('#swing').value === '0' && requests.length === 1);
    overlay('humanize').focus(); overlay('humanize').click(); send([0xf8], replacement); send([0xb0, 9], replacement);
    check('Keyboard-focusable overlays ignore clock and malformed data without learning', overlay('humanize').getAttribute('aria-pressed') === 'true'
      && !(await snapshot()).state.midiBindings.some(binding => binding.target === 'humanize'));
    send([0xb0, 10, 64], replacement);
    const bounded = overlay('humanize').getBoundingClientRect(), target = $('#humanize').getBoundingClientRect();
    check('Overlay geometry follows its real control and shows no text label', bounded.left <= target.left && bounded.right >= target.right
      && bounded.top <= target.top && bounded.bottom >= target.bottom && overlay('humanize').textContent === '', JSON.stringify([bounded, target, overlay('humanize').textContent]));
    frame.style.width = '390px'; await settle();
    const dialOverlay = overlay('track:kick:reverb').getBoundingClientRect(), dial = rows[0].querySelector('.send-dial[data-effect="reverb"]').getBoundingClientRect();
    check('Mobile dial mapping overlays retain separate touch targets and cover their own dial', dialOverlay.width >= 44 && dialOverlay.height >= 44
      && dialOverlay.left <= dial.left && dialOverlay.right >= dial.right && dialOverlay.top <= dial.top && dialOverlay.bottom >= dial.bottom);
    const output = new MidiOutput(() => {}, error => { throw error; });
    const port = { id: 'out', name: 'Keys output', manufacturer: 'Studio', send() {} }, now = performance.now();
    output.transmit(port, [0xb0, 7, 64], now);
    check('Own-output echo protection matches bytes, port identity and timing without swallowing unrelated controllers',
      output.isOwnEcho({ id: 'in', name: 'Keys input', manufacturer: 'Studio' }, [0xb0, 7, 64], now + 5)
      && !output.isOwnEcho({ id: 'other', name: 'Pads', manufacturer: 'Studio' }, [0xb0, 7, 64], now + 5)
      && !output.isOwnEcho({ id: 'in', name: 'Keys input', manufacturer: 'Studio' }, [0xb0, 7, 65], now + 5)
      && !output.isOwnEcho({ id: 'in', name: 'Keys input', manufacturer: 'Studio' }, [0xb0, 7, 64], now - 5)
      && !output.isOwnEcho({ id: 'in', name: 'Keys input', manufacturer: 'Studio' }, [0xb0, 7, 64], now + 100));
  } catch (error) {
    if (!results.some(result => !result.passed)) results.push({ name: 'Channel, popup and MIDI interface interactions complete', passed: false, error: error.message });
  } finally {
    win.URL.createObjectURL = oldURL; win.HTMLAnchorElement.prototype.click = oldClick;
    if (oldRequest) Object.defineProperty(win.navigator, 'requestMIDIAccess', oldRequest);
    else delete win.navigator.requestMIDIAccess;
    win.dispatchEvent(new win.Event('pagehide'));
  }
  return results;
}
