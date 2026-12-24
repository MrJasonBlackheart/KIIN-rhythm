export async function runTimelineTests(frame) {
  const win = frame.contentWindow, doc = win.document, results = [];
  const $ = selector => doc.querySelector(selector);
  const check = (name, value, detail) => {
    results.push({ name, passed: Boolean(value), ...(!value ? { error: JSON.stringify(detail) } : {}) });
    if (!value) throw new Error(name);
  };
  const canonical = value => JSON.stringify(value, (_, item) => item && !Array.isArray(item) && typeof item === 'object'
    ? Object.fromEntries(Object.entries(item).sort(([a], [b]) => a.localeCompare(b))) : item);
  const same = (a, b) => canonical(a) === canonical(b);
  const change = (selector, value) => {
    const element = typeof selector === 'string' ? $(selector) : selector;
    element.value = value; element.dispatchEvent(new win.Event('change', { bubbles: true }));
  };
  const wait = async predicate => {
    for (let i = 0; i < 160; i++) {
      if (predicate()) return;
      await new Promise(resolve => setTimeout(resolve, 25));
    }
    throw new Error(`Timed out: ${$('#message').textContent}`);
  };
  const originalClick = win.HTMLAnchorElement.prototype.click;
  let download;
  win.HTMLAnchorElement.prototype.click = function () { if (this.download) download = this.href; else originalClick.call(this); };
  const snapshot = async () => { $('#save-project').click(); return (await (await win.fetch(download)).json()).state; };
  const open = async state => {
    const transfer = new win.DataTransfer();
    transfer.items.add(new win.File([JSON.stringify({ format: 'bloom-rhythm', version: 4, state })], 'timeline.json', { type: 'application/json' }));
    $('#project-file').files = transfer.files;
    $('#project-file').dispatchEvent(new win.Event('change', { bubbles: true }));
    await wait(() => !$('#project-file').disabled && $('#message').textContent.startsWith('Project opened'));
  };
  const row = index => [...doc.querySelectorAll('.track')][index];
  const body = id => $(`.note-body[data-note-id="${id}"]`);
  const near = (a, b) => Math.abs(a - b) < 1e-8;
  const surface = $('#tracks'), capture = { set: surface.setPointerCapture, has: surface.hasPointerCapture, release: surface.releasePointerCapture };
  let captured = null;
  surface.setPointerCapture = id => { captured = id; };
  surface.hasPointerCapture = id => captured === id;
  surface.releasePointerCapture = () => { captured = null; };
  const point = element => { const rect = element.getBoundingClientRect(); return { clientX: rect.left + rect.width / 2, clientY: rect.top + rect.height / 2 }; };
  const pointer = (type, target, point, pointerType = 'mouse') => target.dispatchEvent(new win.PointerEvent(type, { bubbles: true, cancelable: true, isPrimary: true, button: 0, pointerId: 97, pointerType, ...point }));
  const drag = (target, beats, end = 'pointerup', pointerType = 'mouse') => {
    const start = point(target), width = target.closest('.track').querySelector('.time-lane').getBoundingClientRect().width;
    pointer('pointerdown', target, start, pointerType);
    pointer('pointermove', win, { ...start, clientX: start.clientX + beats / 4 * width }, pointerType);
    pointer(end, win, { ...start, clientX: start.clientX + beats / 4 * width }, pointerType);
  };
  try {
    const fixture = await snapshot();
    for (const track of fixture.tracks) { track.notes = []; track.controllers = []; track.selectedSteps = []; track.selectedNotes = []; }
    fixture.locked = false; fixture.tracks[0].bars = 3; fixture.tracks[1].bars = 2;
    fixture.tracks[0].notes = [
      { id: 'grid-a', time: 0.137, duration: 0.625, velocity: 32, pitch: 36 },
      { id: 'grid-b', time: 1.25, duration: 0.25, velocity: 110, pitch: 36 },
      { id: 'grid-c', time: 4.5, duration: 0.5, velocity: 87, pitch: 36 },
      { id: 'other-pitch', time: 1.75, duration: 0.25, velocity: 73, pitch: 60 },
      { id: 'carry', time: 3.5, duration: 1.5, velocity: 90, pitch: 24 },
    ];
    fixture.tracks[1].notes = [
      { id: 'snare-a', time: 0, duration: 0.25, velocity: 77, pitch: 38 },
      { id: 'snare-b', time: 1, duration: 0.5, velocity: 105, pitch: 38 },
    ];
    await open(fixture);
    const musical = fixture.tracks.map(track => track.notes);
    for (const resolution of [4, 8, 16, 32, 16]) {
      change('#grid', resolution);
      const geometry = [...doc.querySelectorAll('.time-lane')].map(lane => {
        const bounds = lane.getBoundingClientRect(), cells = [...lane.querySelectorAll('.step')].map(cell => cell.getBoundingClientRect());
        return cells.length === resolution && cells.every((cell, index) => Math.abs(cell.width - bounds.width / resolution) < 0.03 && Math.abs(cell.left - bounds.left - index * bounds.width / resolution) < 0.03)
          && win.getComputedStyle(lane.querySelector('.steps')).backgroundImage.includes('repeating-linear-gradient');
      });
      check(`1/${resolution} grid has exact equal subdivisions on all eight rows without rewriting notes`,
        geometry.every(Boolean) && same((await snapshot()).tracks.map(track => track.notes), musical), geometry);
    }
    const lane = row(0).querySelector('.time-lane').getBoundingClientRect(), block = body('grid-a').parentElement.getBoundingClientRect();
    check('Off-grid note position and width reflect exact start and duration, not a decorated grid cell',
      Math.abs(block.left - lane.left - 0.137 / 4 * lane.width) < 0.05 && Math.abs(block.width - 0.625 / 4 * lane.width) < 0.05);
    check('Cross-bar note marks its outgoing continuation', body('carry').parentElement.classList.contains('continues-right'));
    check('Notes running past the visible bar show no arrow glyph', ['::before', '::after'].every(pseudo => ['none', 'normal'].includes(win.getComputedStyle(body('carry').parentElement, pseudo).content)));
    row(0).querySelector(`.bar-square[data-bar="${1}"]`).dispatchEvent(new win.MouseEvent('click', { bubbles: true, altKey: true }));
    const carried = body('carry').parentElement.getBoundingClientRect();
    check('Next bar renders the same note identity and truthful remaining duration',
      body('carry').parentElement.classList.contains('continues-left') && Math.abs(carried.width - lane.width / 4) < 0.05);
    row(0).querySelector(`.bar-square[data-bar="${0}"]`).dispatchEvent(new win.MouseEvent('click', { bubbles: true, altKey: true })); change('#grid', 32);
    drag(body('grid-a'), 0.5);
    let edited = (await snapshot()).tracks[0].notes.find(note => note.id === 'grid-a');
    check('Dragging the note body snaps to the selected 32nd grid and preserves duration', near(edited.time, 0.625) && near(edited.duration, 0.625) && captured === null);
    const moved = await snapshot();
    body('grid-a').dispatchEvent(new win.MouseEvent('click', { bubbles: true, cancelable: true, detail: 1 }));
    check('Drag release suppresses the follow-up click rather than deleting the moved note', same(await snapshot(), moved));
    drag(body('grid-a').parentElement.querySelector('.resize-end'), 0.5);
    edited = (await snapshot()).tracks[0].notes.find(note => note.id === 'grid-a');
    check('Right edge drag changes the stored end and live rendered width', near(edited.time, 0.625) && near(edited.duration, 1.125)
      && Math.abs(body('grid-a').parentElement.getBoundingClientRect().width - edited.duration / 4 * row(0).querySelector('.time-lane').getBoundingClientRect().width) < 0.05);
    drag(body('grid-a').parentElement.querySelector('.resize-start'), -0.25);
    edited = (await snapshot()).tracks[0].notes.find(note => note.id === 'grid-a');
    check('Left edge drag retains the exact end while moving the start', near(edited.time, 0.375) && near(edited.duration, 1.375));
    drag(body('grid-a').parentElement.querySelector('.resize-end'), 0.25, 'pointerup', 'touch');
    edited = (await snapshot()).tracks[0].notes.find(note => note.id === 'grid-a');
    const touchLonger = near(edited.duration, 1.625);
    drag(body('grid-a').parentElement.querySelector('.resize-end'), -0.25, 'pointerup', 'touch');
    edited = (await snapshot()).tracks[0].notes.find(note => note.id === 'grid-a');
    check('Touch pointers resize note edges in both directions', touchLonger && near(edited.time, 0.375) && near(edited.duration, 1.375), edited);
    const keyboardEdge = body('grid-a').parentElement.querySelector('.resize-end');
    keyboardEdge.focus();
    keyboardEdge.dispatchEvent(new win.KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true }));
    edited = (await snapshot()).tracks[0].notes.find(note => note.id === 'grid-a');
    const { soundDuration } = await import('../audio.js?v=f7b0e0c');
    check('Keyboard-accessible edge sliders resize to the grid without exceeding source sound',
      keyboardEdge.getAttribute('role') === 'slider' && near(edited.duration, soundDuration(moved.tracks[0], { ...edited, duration: 1.5 }, moved.tempo, moved.kit)));
    keyboardEdge.dispatchEvent(new win.KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true, cancelable: true }));
    $('#snap').click(); drag(body('grid-a'), 0.117);
    edited = (await snapshot()).tracks[0].notes.find(note => note.id === 'grid-a');
    check('Snap-off dragging preserves fine off-grid timing', Math.abs(edited.time + (edited.micro || 0) * moved.tempo / 60000 - 0.492) < 0.002);
    const beforeCancel = await snapshot();
    drag(body('grid-a').parentElement.querySelector('.resize-end'), 0.75, 'pointercancel');
    check('Pointer cancellation restores exact note data and selection, releasing capture', same(await snapshot(), beforeCancel) && captured === null && !doc.body.classList.contains('note-drag'));
    const touchPoint = point(body('grid-a'));
    pointer('pointerdown', body('grid-a'), touchPoint, 'touch');
    pointer('pointermove', win, { ...touchPoint, clientY: touchPoint.clientY + 25 }, 'touch');
    pointer('pointerup', win, { ...touchPoint, clientY: touchPoint.clientY + 25 }, 'touch');
    body('grid-a').dispatchEvent(new win.MouseEvent('click', { bubbles: true, detail: 1 }));
    const afterVertical = await snapshot(), noteBefore = beforeCancel.tracks[0].notes.find(note => note.id === 'grid-a'), noteAfter = afterVertical.tracks[0].notes.find(note => note.id === 'grid-a');
    check('A vertical touch drag on a note is a note drag (no page scroll): it moves nothing sideways and does not delete the note',
      noteAfter && afterVertical.tracks[0].notes.length === beforeCancel.tracks[0].notes.length && Math.abs(noteAfter.time - noteBefore.time) < 0.25 && noteAfter.duration === noteBefore.duration);
    pointer('pointerdown', body('grid-a'), point(body('grid-a')), 'touch');
    await wait(() => !$('#note-popover').hidden);
    pointer('pointerup', win, point(body('grid-a')), 'touch');
    body('grid-a').dispatchEvent(new win.MouseEvent('click', { bubbles: true, cancelable: true, detail: 1 }));
    check('Long-press on a duration block opens its exact note without starting a drag or deleting it',
      $('#context-notes').value === 'grid-a' && !$('#note-popover').hidden && same(await snapshot(), afterVertical) && captured === null);
    $('#note-pitch').dispatchEvent(new win.KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    check('Actual-note contextual editing returns keyboard focus to the note block', $('#note-popover').hidden && doc.activeElement === body('grid-a'));
    $('#note-select').click();
    const beforeCommand = await snapshot();
    const command = !body('grid-a').dispatchEvent(new win.MouseEvent('click', { bubbles: true, cancelable: true, metaKey: true }));
    check('Command-click on a real note block opens its exact identity even in Select mode',
      command && $('#context-notes').value === 'grid-a' && !$('#note-popover').hidden && same(await snapshot(), beforeCommand));
    check('Short-note duration sliders retain useful fine-range travel', Number($('#note-duration').max) === 16);
    $('#close-note').click();
    for (const id of ['grid-a', 'grid-b', 'other-pitch', 'snare-a', 'snare-b']) body(id).click();
    row(0).querySelector(`.bar-square[data-bar="${1}"]`).dispatchEvent(new win.MouseEvent('click', { bubbles: true, altKey: true })); body('grid-c').click();
    const beforeTie = await snapshot();
    check('Selection retains four notes across bars and tracks', beforeTie.tracks[0].selectedNotes.length === 4);
    check('Retained fine selection explicitly identifies its 32nd-note target units', $('#target-summary').textContent.includes('1/32 positions') && $('#randomize').title.includes('1/32 positions'));
    check('There is no Tie button', !$('#tie'));
    const tied = beforeTie;
    await open(tied);
    check('Saved grid, note identities, long tied durations and fine timing reopen exactly', same(await snapshot(), tied));
    check('Redundant per-row Select bar and standalone track editor controls are removed',
      !$('.select-bar, #editor, #editor-track, #editor-bar, #sound-info, #track-output, #reset-sound, #all-global-kit')
      && doc.querySelectorAll('.bar-grid').length === 8 && $('#midi-output') && $('#connect-midi'));
    for (let index = 0; index < 8; index++) {
      row(index).querySelector('.voice-name').click();
      check(`Instrument name opens only track ${index + 1}'s sound and MIDI controls`,
        !$('#track-popover').hidden && $('#track-heading').textContent.startsWith(row(index).querySelector('.voice-name').textContent)
        && Number($('#track-channel').value) === tied.tracks[index].channel && $('#track-channel').labels[0].textContent.startsWith('MIDI Out Channel'));
      $('#close-track').click();
      check(`Track ${index + 1} popup returns focus to its instrument name`, doc.activeElement === row(index).querySelector('.voice-name'));
    }
    row(1).querySelector('.voice-name').click(); change('#track-channel', 16);
    check('MIDI Out Channel changes only the chosen track and keeps global routing', (await snapshot()).tracks[1].channel === 16 && (await snapshot()).tracks[0].channel === tied.tracks[0].channel
      && (await snapshot()).tracks.every(track => track.output === 'global'));
    $('#track-channel').dispatchEvent(new win.KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    check('Escape closes track settings with sensible keyboard focus', $('#track-popover').hidden && doc.activeElement === row(1).querySelector('.voice-name'));
    frame.style.width = '390px'; await new Promise(resolve => setTimeout(resolve, 50));
    row(7).querySelector('.voice-name').click();
    const popup = $('#track-popover').getBoundingClientRect();
    check('Track settings stay inside the mobile viewport with internal scrolling, not page overflow',
      popup.left >= 8 && popup.right <= 382 && popup.top >= 8 && popup.bottom <= win.innerHeight - 8
      && doc.documentElement.scrollWidth === 390, { left: popup.left, right: popup.right, top: popup.top, bottom: popup.bottom });
    $('.controller-editor').open = true;
    await new Promise(resolve => setTimeout(resolve, 50));
    const expanded = $('#track-popover').getBoundingClientRect();
    check('Expanding timed MIDI controls repositions/clamps the popup inside the mobile viewport',
      expanded.top >= 8 && expanded.bottom <= win.innerHeight - 8);
    $('#tempo').dispatchEvent(new win.PointerEvent('pointerdown', { bubbles: true, isPrimary: true, button: 0 }));
    check('Outside interaction dismisses track settings', $('#track-popover').hidden);
    const long = await snapshot();
    long.tracks[0].notes.find(note => note.id === 'grid-a').duration = 40;
    long.tracks[0].editBar = 0;
    await open(long);
    body('grid-a').dispatchEvent(new win.MouseEvent('contextmenu', { bubbles: true, cancelable: true, button: 2 }));
    check('Duration slider expands for long tied/saved notes without truncating their values',
      Number($('#note-duration').max) >= 40 && Number($('#note-duration').value) === 40 && $('#note-duration-value').textContent.includes('gate 40'));
    const audible = soundDuration(long.tracks[0], long.tracks[0].notes.find(note => note.id === 'grid-a'), long.tempo, long.kit);
    check('Long gates render only the pitched source length without phantom later-bar continuation',
      near(Number(body('grid-a').dataset.soundDuration), audible)
      && Math.abs(body('grid-a').parentElement.getBoundingClientRect().width - audible / 4 * row(0).querySelector('.time-lane').getBoundingClientRect().width) < 0.05
      && !body('grid-a').parentElement.classList.contains('continues-right'));
    const slider = (selector, value) => { $(selector).value = value; $(selector).dispatchEvent(new win.Event('input', { bubbles: true })); };
    slider('#note-pitch', 48);
    check('Pitch edits immediately halve the rendered sound length without shortening the stored gate',
      near(Number(body('grid-a').dataset.soundDuration), audible / 2) && Number(body('grid-a').dataset.duration) === 40);
    change('#tempo', long.tempo * 2);
    check('Tempo changes immediately recompute the sound length in grid beats', near(Number(body('grid-a').dataset.soundDuration), audible));
    change('#global-kit', '707');
    check('Kit changes immediately shorten the visual source duration', Number(body('grid-a').dataset.soundDuration) < audible / 2);
    slider('#note-pitch', 36);
    $('#close-note').click(); row(0).querySelector('.voice-name').click();
    const context = new win.OfflineAudioContext(1, 9600, 48000), sample = context.createBuffer(1, 9600, 48000);
    sample.getChannelData(0).fill(0.25, 0, 4800);
    const { encodeWav } = await import('../files.js?v=f7b0e0c'), transfer = new win.DataTransfer();
    transfer.items.add(new win.File([encodeWav(sample)], 'short-with-silence.wav', { type: 'audio/wav' }));
    $('#sound-file').files = transfer.files; $('#sound-file').dispatchEvent(new win.Event('change', { bubbles: true }));
    await wait(() => !$('#sound-file').disabled && $('#message').textContent.startsWith('Loaded short-with-silence'));
    check('Uploading a short sound clips the note to decoded audio, excluding its trailing silence',
      Math.abs(Number(body('grid-a').dataset.soundDuration) - 0.1 * long.tempo * 2 / 60) < 0.001
      && Number(body('grid-a').dataset.duration) === 40);
    change('#track-kit', '909');
    check('Returning from a retained upload to a kit immediately restores the kit sound length',
      Number(body('grid-a').dataset.soundDuration) > 2 && (await snapshot()).tracks[0].sample.name === 'short-with-silence.wav');
    $('#close-track').click();
    if ($('#note-select').getAttribute('aria-pressed') === 'true') $('#note-select').click();
    const beforeLimit = await snapshot();
    drag(body('grid-a').parentElement.querySelector('.resize-start'), -0.5);
    check('Dragging left beyond the source limit retains the visible end and does not erase a retained long gate',
      same((await snapshot()).tracks[0].notes.find(note => note.id === 'grid-a'), beforeLimit.tracks[0].notes.find(note => note.id === 'grid-a')));
    row(0).querySelector(`.bar-square[data-bar="${1}"]`).dispatchEvent(new win.MouseEvent('click', { bubbles: true, altKey: true }));
    check('Expired sounds do not leave long-gate note blocks in subsequent bars', !body('grid-a'));
    const groove = structuredClone(fixture);
    for (const track of groove.tracks) { track.notes = []; track.controllers = []; track.selectedSteps = []; track.selectedNotes = []; }
    groove.swing = 0; groove.humanize = 0; groove.grid = 16; groove.selectionResolution = 16; groove.snap = true;
    groove.tracks[0].bars = 2; groove.tracks[0].editBar = 0;
    groove.tracks[0].notes = [
      { id: 'groove-middle', time: 0.5, duration: 0.5, velocity: 100, pitch: 36 },
      { id: 'groove-manual', time: 2.137, duration: 0.375, velocity: 76, pitch: 36 },
      { id: 'groove-boundary', time: 3.98, duration: 0.25, velocity: 90, pitch: 36 },
      { id: 'groove-start', time: 0, duration: 0.125, velocity: 60, pitch: 36 },
      { id: 'groove-end', time: 7.999, duration: 0.25, velocity: 80, pitch: 36 },
      { id: 'groove-hidden', time: 12, duration: 0.5, velocity: 80, pitch: 36 },
    ];
    await open(groove);
    const { eventsInRange } = await import('../core.js?v=f7b0e0c');
    const scheduledGeometry = async () => {
      const state = await snapshot(), track = state.tracks[0], start = track.editBar * 4;
      const bounds = row(0).querySelector('.time-lane').getBoundingClientRect();
      const scheduled = eventsInRange(state, 0, 8, [track]);
      return scheduled.every(event => {
        const element = body(event.id), duration = soundDuration(track, event, state.tempo, state.kit);
        const visible = event.time < start + 4 && event.time + duration > start;
        if (!visible) return !element;
        if (!element) return false;
        const rect = element.parentElement.getBoundingClientRect();
        return near(Number(element.dataset.renderedTime), event.time)
          && Math.abs(rect.left - bounds.left - (Math.max(start, event.time) - start) / 4 * bounds.width) < 0.05
          && Math.abs(rect.width - (Math.min(start + 4, event.time + duration) - Math.max(start, event.time)) / 4 * bounds.width) < 0.05;
      }) && !body('groove-hidden');
    };
    for (const [swing, humanize] of [[0, 25], [0, 67], [0, 100], [60, 0], [60, 100], [0, 0]]) {
      slider('#swing', swing); slider('#humanize', humanize);
      for (const bar of [0, 1]) {
        row(0).querySelector(`.bar-square[data-bar="${bar}"]`).dispatchEvent(new win.MouseEvent('click', { bubbles: true, altKey: true }));
        check(`Swing ${swing}/Humanize ${humanize}, bar ${bar + 1}, exactly matches scheduled starts and clipped sound bounds`,
          await scheduledGeometry() && same((await snapshot()).tracks[0].notes, groove.tracks[0].notes));
      }
    }
    row(0).querySelector(`.bar-square[data-bar="${0}"]`).dispatchEvent(new win.MouseEvent('click', { bubbles: true, altKey: true })); slider('#swing', 60); slider('#humanize', 100);
    const stable = body('groove-middle').dataset.renderedTime;
    change('#grid', 64); change('#grid', 16);
    check('Groove rerenders stay deterministic without cumulative jitter or writing manual note times',
      body('groove-middle').dataset.renderedTime === stable && same((await snapshot()).tracks[0].notes, groove.tracks[0].notes));
    drag(body('groove-middle').parentElement.querySelector('.resize-end'), 0.25);
    let updated = (await snapshot()).tracks[0].notes.find(note => note.id === 'groove-middle');
    check('Humanized right-edge drag applies its delta once while snapping the underlying musical end',
      near(updated.time, 0.5) && near(updated.duration, 0.75) && await scheduledGeometry());
    const visibleEnd = Number(body('groove-middle').dataset.renderedTime) + Number(body('groove-middle').dataset.soundDuration);
    drag(body('groove-middle').parentElement.querySelector('.resize-start'), -0.25);
    updated = (await snapshot()).tracks[0].notes.find(note => note.id === 'groove-middle');
    check('Left-edge editing across a swing region retains the actual visible end without double displacement',
      near(updated.time, 0.25) && near(Number(body('groove-middle').dataset.renderedTime) + Number(body('groove-middle').dataset.soundDuration), visibleEnd)
      && await scheduledGeometry());
    change('#grid', 64);
    const gridNotes = (await snapshot()).tracks.map(track => track.notes);
    const geometry64 = () => [...doc.querySelectorAll('.time-lane')].every(lane => {
      const bounds = lane.getBoundingClientRect(), cells = [...lane.querySelectorAll('.step')];
      return cells.length === 64 && cells.every((cell, index) => {
        const rect = cell.getBoundingClientRect();
        return Math.abs(rect.width - bounds.width / 64) < 0.03 && Math.abs(rect.left - bounds.left - index * bounds.width / 64) < 0.03 && rect.width >= 23.9;
      });
    });
    check('1/64 has exactly 64 equally sized usable cells on all rows, preserving note data', geometry64() && same((await snapshot()).tracks.map(track => track.notes), gridNotes));
    frame.style.width = '390px';
    check('Mobile 64th grid retains equal hit areas and horizontal access instead of shrinking notes',
      geometry64() && $('.sequencer-scroll').scrollWidth > $('.sequencer-scroll').clientWidth);
    frame.style.width = '1280px';
    drag(body('groove-middle'), 0.0625);
    updated = (await snapshot()).tracks[0].notes.find(note => note.id === 'groove-middle');
    check('Displaced notes drag on the 64th musical grid, not their already-humanized position', near(updated.time, 0.3125) && await scheduledGeometry());
    $('#snap').click(); drag(body('groove-middle'), 0.117);
    updated = (await snapshot()).tracks[0].notes.find(note => note.id === 'groove-middle');
    check('Free dragging preserves precise manual offsets under combined groove', near(updated.time, 0.4295) && await scheduledGeometry());
    body('groove-middle').dispatchEvent(new win.PointerEvent('pointerdown', { bubbles: true, isPrimary: true, pointerType: 'mouse', pointerId: 98, button: 2, ...point(body('groove-middle')) }));
    body('groove-middle').dispatchEvent(new win.MouseEvent('contextmenu', { bubbles: true, cancelable: true, button: 2 }));
    const beforeNudge = await snapshot();
    $('#note-later').click();
    updated = (await snapshot()).tracks[0].notes.find(note => note.id === 'groove-middle');
    check('Context editing targets the displaced note identity and nudges stored time exactly once',
      $('#context-notes').value === 'groove-middle' && near(updated.time, 0.4295 + 0.005 * beforeNudge.tempo / 60) && await scheduledGeometry());
    $('#close-note').click(); $('#snap').click();
    row(0).querySelectorAll('.step')[31].click();
    const added = await snapshot();
    check('64th background cells add notes at the true subdivision and save/reopen without quantization',
      added.tracks[0].notes.some(note => note.time === 31 / 16) && added.grid === 64 && added.selectionResolution === 64);
    await open(added);
    check('64th grid and groove-aware note geometry reopen exactly', same(await snapshot(), added) && await scheduledGeometry());
  } catch (error) {
    if (!results.some(result => !result.passed)) results.push({ name: 'Timeline interactions complete', passed: false, error: error.message });
  } finally {
    surface.setPointerCapture = capture.set; surface.hasPointerCapture = capture.has; surface.releasePointerCapture = capture.release;
    win.HTMLAnchorElement.prototype.click = originalClick;
    win.dispatchEvent(new win.Event('pagehide'));
  }
  return results;
}
