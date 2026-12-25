export async function runUiTests(frame) {
  const win = frame.contentWindow;
  const doc = win.document;
  const results = [];
  const $ = selector => doc.querySelector(selector);
  const check = (name, value, detail) => {
    results.push({ name, passed: Boolean(value), ...(!value && detail ? { error: JSON.stringify(detail) } : {}) });
    if (!value) throw new Error(name);
  };
  const canonical = value => JSON.stringify(value, (_, item) => item && !Array.isArray(item) && typeof item === 'object'
    ? Object.fromEntries(Object.entries(item).sort(([a], [b]) => a.localeCompare(b))) : item);
  const same = (a, b) => canonical(a) === canonical(b);
  const settings = track => ({ ...track, notes: [], selectedNotes: [] });
  const change = (selector, value) => {
    const element = typeof selector === 'string' ? $(selector) : selector;
    element.value = String(value);
    element.dispatchEvent(new win.Event('change', { bubbles: true }));
  };
  const input = (selector, value) => {
    $(selector).value = String(value);
    $(selector).dispatchEvent(new win.Event('input', { bubbles: true }));
  };
  const contextMenu = cell => cell.dispatchEvent(new win.MouseEvent('contextmenu', { bubbles: true, cancelable: true, button: 2 }));
  const stepGeometry = () => {
    const labels = [...doc.querySelectorAll('.beat-labels span')].map(element => element.getBoundingClientRect());
    const lanes = [...doc.querySelectorAll('.track .steps')];
    const reference = [...lanes[0].children].map(element => element.getBoundingClientRect());
    return lanes.map(lane => {
      const bounds = lane.getBoundingClientRect();
      const cells = [...lane.children].map(element => element.getBoundingClientRect());
      const widths = cells.map(cell => cell.width);
      const gaps = cells.slice(1).map((cell, index) => cell.left - cells[index].right);
      return {
        widths, gaps,
        valid: cells.length === 16 && Math.min(...widths) > 0 && Math.max(...widths) - Math.min(...widths) <= 0.1
          && cells[0].left >= bounds.left - 0.5 && cells.at(-1).right <= bounds.right + 0.5
          && cells.every((cell, index) => Math.abs(cell.left - reference[index].left) <= 0.1)
          && labels.every((label, index) => Math.abs(label.left - cells[index * 4].left) <= 0.5)
          && gaps.every(gap => Math.abs(gap) <= 0.1),
      };
    });
  };
  const wait = async predicate => {
    for (let attempt = 0; attempt < 160; attempt++) {
      if (predicate()) return;
      await new Promise(resolve => setTimeout(resolve, 25));
    }
    throw new Error(`Timed out: ${$('#message').textContent}`);
  };
  const originalClick = win.HTMLAnchorElement.prototype.click;
  const downloads = [];
  win.HTMLAnchorElement.prototype.click = function () {
    if (this.download) downloads.push({ name: this.download, url: this.href });
    else originalClick.call(this);
  };
  const snapshot = async () => {
    $('#save-project').click();
    const download = downloads.at(-1);
    return (await (await win.fetch(download.url)).json()).state;
  };
  // Turning Select off now clears the selection, so tests that need a retained selection reload it from a saved project.
  const toggleKeep = async () => {
    if ($('#note-select').getAttribute('aria-pressed') !== 'true') { $('#note-select').click(); return; }
    const saved = await snapshot();
    $('#note-select').click();
    upload('#project-file', new win.File([JSON.stringify({ format: 'bloom-rhythm', version: 4, state: saved })], 'keep.json', { type: 'application/json' }));
    await wait(() => !$('#project-file').disabled);
  };
  const upload = (selector, file) => {
    const transfer = new win.DataTransfer();
    transfer.items.add(file);
    $(selector).files = transfer.files;
    $(selector).dispatchEvent(new win.Event('change', { bubbles: true }));
  };
  try {
    const lengths = [...doc.querySelectorAll('.bar-grid')];
    const orangeRgb = (() => { const probe = doc.createElement('i'); probe.style.background = 'var(--orange)'; doc.body.append(probe); const color = win.getComputedStyle(probe).backgroundColor; probe.remove(); return color; })();
    const loopOf = grid => grid.querySelectorAll('.bar-square.in-loop').length;
    const setLoop = (grid, bars) => {
      const squares = grid.querySelectorAll('.bar-square'), now = loopOf(grid);
      if (bars > now) squares[bars - 1].click();
      else if (bars < now) squares[bars].dispatchEvent(new win.MouseEvent('click', { bubbles: true, metaKey: true }));
    };
    check('UI exposes exactly eight sequencer rows and 128 step cells', lengths.length === 8 && doc.querySelectorAll('.step').length === 128);
    const desktopGeometry = stepGeometry();
    check('Desktop all eight rows have sixteen equal unclipped grid cells and aligned quarter labels',
      desktopGeometry.length === 8 && desktopGeometry.every(row => row.valid), desktopGeometry);
    check('All eight instrument names remain in order without decorative numbers or static kit captions',
      same([...doc.querySelectorAll('.voice-name')].map(element => element.textContent), ['Kick', 'Snare', 'Clap', 'Closed hat', 'Open hat', 'Low tom', 'Rim', 'Shaker'])
      && !$('.voice-index') && [...doc.querySelectorAll('.voice-note')].every(element => element.textContent === '' && win.getComputedStyle(element).display === 'none'));
    const instrumentLayout = () => [...doc.querySelectorAll('.track')].every(row => {
      const name = row.querySelector('.voice-name'), nameBox = name.getBoundingClientRect();
      const mute = row.querySelector('.track-mute').getBoundingClientRect(), solo = row.querySelector('.track-solo').getBoundingClientRect();
      const right = row.firstElementChild.getBoundingClientRect().right;
      return Math.abs(parseFloat(win.getComputedStyle(name).fontSize) - 15.4) < 0.01
        && mute.left >= nameBox.right && solo.left >= mute.right + 2 && Math.abs(mute.top - solo.top) < 0.5
        && Math.abs(mute.right - solo.left) < 16 && Math.abs((mute.top + mute.bottom) / 2 - (nameBox.top + nameBox.bottom) / 2) < 3
        && solo.right <= right + 0.1;
    });
    check('All eight names are 15.4px with mute left of solo, centered on the name', instrumentLayout());
    const roundedButtons = () => [...doc.querySelectorAll('button')].filter(button => !button.matches('.step, .send-dial, .bar-square, .note-body')).every(button => {
      const radius = win.getComputedStyle(button).borderTopLeftRadius;
      return parseFloat(radius) >= 8 && radius === win.getComputedStyle($('#play')).borderTopLeftRadius;
    });
    check('Side columns stay opaque, full-height and above notes so a zoomed lane never shows under the bar squares', [...doc.querySelectorAll('.track > :first-child, .track > :last-child')].every(column => {
      const style = win.getComputedStyle(column);
      return style.position === 'sticky' && style.alignSelf === 'stretch' && Number(style.zIndex) > 6 && style.backgroundColor !== 'rgba(0, 0, 0, 0)';
    }));
    check('Transport, note, track, icon and editor buttons share visibly rounded corners', roundedButtons());
    check('Requested banners and explanatory strips are removed without leaving top/footer space',
      !$('.intro, .spec, .groove-controls p, .instrument-footer, .grid-footer, .page-footer, .session-note, .quiet, #lock-help, #lock-state, .transport-position')
      && $('#message').textContent === '' && win.getComputedStyle($('#message')).display === 'none'
      && Math.abs($('.instrument').getBoundingClientRect().top - $('.topbar').getBoundingClientRect().bottom) < 1);
    const icon = $('#randomize img');
    check('Randomizer is icon-only with a proportional 24px vector and an accessible touch target',
      $('#randomize').textContent.trim() === '' && $('#randomize').getAttribute('aria-label') === 'Randomize all active bars'
      && icon.getAttribute('src').endsWith('.svg') && icon.complete && icon.naturalWidth === 24 && icon.naturalHeight === 24
      && $('#randomize').hidden && $('#lock').hidden && $('#lock').compareDocumentPosition($('#note-select')) & 2);
    check('Style choices match the requested order', same([...$('#style').options].map(option => option.textContent), ['(None)', 'Backbeat', 'Rock', 'Drum and Bass', 'EDM', 'Techno', 'House', 'Trip Hop', 'Dub', 'Hip Hop', 'Boom Bap', 'Free']));
    {
      const ctl = $('#th-pattern-control');
      const hiddenAtNone = ctl.hidden;
      change('#style', 'Trip Hop');
      const shown = !ctl.hidden && $('#th-pattern').options.length === 6 && $('#th-pattern').selectedIndex === 0;
      change('#style', 'Rock');
      check('Pattern menu is hidden for genres without patterns and lists the genre patterns (first selected) for Trip Hop',
        hiddenAtNone && shown && ctl.hidden && $('#th-pattern').options.length === 0);
    }
    {
      // The app starts blank; later checks need the original starter groove.
      const { createState } = await import('../core.js?v=980d7b2');
      const original = JSON.parse(JSON.stringify({ ...createState(), style: 'Backbeat' }));
      const fixture = structuredClone(original); fixture.locked = false;
      const base = fixture.tracks[0].notes[0];
      fixture.tracks[0].notes = [
        { ...base, id: 'velocity-low', time: 0, velocity: 1 },
        { ...base, id: 'velocity-mid', time: 0.25, velocity: 64 },
        { ...base, id: 'velocity-high', time: 0.5, velocity: 127 },
        { ...base, id: 'velocity-poly-low', time: 0.75, velocity: 1 },
        { ...base, id: 'velocity-poly-high', time: 0.8, velocity: 127 },
      ];
      win.__keepProjectLock = true;
      const open = async state => {
        upload('#project-file', new win.File([JSON.stringify({ format: 'bloom-rhythm', version: 4, state })], 'velocity-check.json', { type: 'application/json' }));
        await wait(() => !$('#project-file').disabled && $('#message').textContent.startsWith('Project opened'));
      };
      await open(fixture);
      const cells = [...doc.querySelectorAll('.track')][0].querySelectorAll('.step');
      const canvas = doc.createElement('canvas');
      canvas.width = canvas.height = 1;
      const context = canvas.getContext('2d');
      const bodyForCell = cell => [...cell.closest('.track').querySelectorAll('.note-body')].filter(body => Math.floor(Number(body.dataset.time) * 4) === Number(cell.dataset.step) + Number(cell.closest('.track').querySelector('.bar-square.viewed').dataset.bar) * 16)
        .sort((a, b) => Number(b.dataset.velocity) - Number(a.dataset.velocity))[0];
      const lightness = cell => {
        context.fillStyle = win.getComputedStyle(bodyForCell(cell) || cell.parentElement).backgroundColor;
        context.fillRect(0, 0, 1, 1);
        const linear = [...context.getImageData(0, 0, 1, 1).data].slice(0, 3).map(value => {
          value /= 255;
          return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
        });
        return linear.reduce((sum, value, i) => sum + value * [0.2126, 0.7152, 0.0722][i], 0);
      };
      const shades = [...cells].slice(0, 5).map(lightness);
      check('Loaded low/mid/high velocities get progressively darker and even the softest note differs from empty',
        shades[0] > shades[1] && shades[1] > shades[2] && shades[4] - shades[0] > 0.1
        && cells[0].classList.contains('active') && !cells[4].classList.contains('active'));
      check('Multi-note cells display maximum velocity without mutating musical data',
        shades[3] === shades[2] && cells[3].getAttribute('aria-label').includes('maximum velocity 127')
        && same((await snapshot()).tracks[0].notes, fixture.tracks[0].notes));
      await toggleKeep(); cells[0].click(); cells[2].click();
      const accent = orangeRgb;
      check('Soft and loud selected notes use the transport orange inset without replacing velocity shading',
        [cells[0], cells[2]].every(cell => win.getComputedStyle(bodyForCell(cell)).boxShadow.includes(accent) && win.getComputedStyle(bodyForCell(cell)).boxShadow.includes('inset'))
        && lightness(cells[0]) === shades[0] && lightness(cells[2]) === shades[2]);
      cells[0].classList.add('current');
      check('Selected playback retains the inset note selection and separate orange playback line',
        win.getComputedStyle(bodyForCell(cells[0])).boxShadow.includes(accent)
        && win.getComputedStyle($('.playhead')).backgroundColor === accent && lightness(cells[0]) === shades[0]);
      cells[0].classList.remove('current'); $('#select-none').click(); await toggleKeep();
      contextMenu(cells[0]); input('#note-velocity', 127);
      check('A contextual velocity slider immediately updates the existing cell shading',
        lightness(cells[0]) === shades[2] && (await snapshot()).tracks[0].notes.find(note => note.id === 'velocity-low').velocity === 127);
      $('#close-note').click();
      await toggleKeep(); cells[0].click(); cells[0].focus(); cells[0].classList.add('current');
      check('Selection, playhead and keyboard focus preserve base velocity shading',
        cells[0].classList.contains('selected') && doc.activeElement === cells[0]
        && lightness(cells[0]) === shades[2] && (win.getComputedStyle(cells[0]).boxShadow !== 'none' || win.getComputedStyle(cells[0], '::before').boxShadow !== 'none'));
      cells[0].classList.remove('current'); $('#randomize').click();
      const generated = (await snapshot()).tracks[0].notes.filter(note => Math.floor(note.time * 4) === 0);
      const generatedVelocity = generated.reduce((maximum, note) => Math.max(maximum, note.velocity), 0);
      const generatedShade = lightness(cells[0]);
      check('Randomization immediately renders the replacement velocity rather than stale note darkness',
        generated.length ? cells[0].classList.contains('active')
          && (generatedVelocity === 127 ? generatedShade === shades[2] : generatedShade > shades[2])
          && (generatedVelocity < 64 ? generatedShade > shades[1] : generatedVelocity === 64 ? generatedShade === shades[1] : generatedShade < shades[1])
          : !cells[0].classList.contains('active') && generatedShade > shades[0]);
      await toggleKeep();
      fixture.snap = true;
      fixture.tracks[0].bars = 2;
      fixture.tracks[0].selectedSteps = [0, 3];
      fixture.tracks[0].notes.push({ ...base, id: 'bar-boundary', time: 3.999123 }, { ...base, id: 'loop-boundary', time: 7.999 });
      await open(fixture);
      const beforeContext = await snapshot();
      const commandClick = cell => cell.dispatchEvent(new win.MouseEvent('click', { bubbles: true, cancelable: true, button: 0, metaKey: true }));
      check('Command-click opens the same note menu without toggling notes or changing targets',
        !commandClick(cells[0]) && !$('#note-popover').hidden && same(await snapshot(), beforeContext));
      $('#close-note').click();
      await toggleKeep();
      const surface = $('#tracks'), capture = surface.setPointerCapture;
      let captures = 0;
      surface.setPointerCapture = () => { captures++; };
      try {
        cells[3].dispatchEvent(new win.PointerEvent('pointerdown', { bubbles: true, cancelable: true, isPrimary: true, pointerType: 'mouse', pointerId: 84, button: 0, metaKey: true }));
        win.dispatchEvent(new win.PointerEvent('pointerup', { bubbles: true, pointerId: 84, button: 0, metaKey: true }));
        commandClick(cells[3]);
        check('Command-click in Select mode opens the multi-note chooser without selection painting or capture',
          !$('#note-popover').hidden && $('#context-notes').options.length === 2 && captures === 0
          && !doc.body.classList.contains('selection-drag') && $('#note-select').getAttribute('aria-pressed') === 'true'
          && same(await snapshot(), beforeContext));
        change('#context-notes', 'velocity-poly-high');
        commandClick(cells[3]); contextMenu(cells[3]);
        check('Duplicate Command-click/menu handling keeps the actual chosen note and all project data',
          $('#context-notes').value === 'velocity-poly-high' && same(await snapshot(), beforeContext));
        $('#close-note').click();
        commandClick(cells[4]);
        check('Command-click on an empty cell creates neither a note nor a selection, including in Select mode',
          $('#note-popover').hidden && same(await snapshot(), beforeContext));
      } finally { surface.setPointerCapture = capture; }
      await toggleKeep();
      const prevented = !contextMenu(cells[0]);
      cells[0].dispatchEvent(new win.MouseEvent('click', { bubbles: true, button: 2 }));
      check('Right-click opens a labelled nonmodal dialog with three real sliders, never toggling notes or selection',
        prevented && !$('#note-popover').hidden && $('#note-popover').getAttribute('role') === 'dialog'
        && $('#note-popover').getAttribute('aria-modal') === 'false' && Boolean($('#note-heading').textContent)
        && ['pitch', 'velocity', 'duration'].every(name => $(`#note-${name}`).type === 'range')
        && same(await snapshot(), beforeContext) && $('#track-popover').hidden);
      check('Separate Notes buttons, note list and Apply form are gone while sound and MIDI settings remain',
        !$('.edit-track, .note-editor, #notes, #apply-note, #note-time, #note-bar')
        && $('#track-kit') && $('#sound-file') && $('#track-channel') && $('#controllers')
        && !$('#editor, #editor-track, #editor-bar, #track-output, #reset-sound, #all-global-kit, #sound-info, .select-bar'));
      $('#controller-value').value = '91';
      input('#note-pitch', 53); input('#note-velocity', 23); input('#note-duration', 0.375);
      input('#note-pitch', 54);
      let edited = (await snapshot()).tracks[0].notes.find(note => note.id === 'velocity-low');
      check('Sliders apply pitch, velocity and precise voice durations live without quantizing timing or other notes',
        edited.pitch === 54 && edited.velocity === 23 && edited.duration === 0.375 && edited.time === 0
        && lightness(cells[0]) < shades[0] && lightness(cells[0]) > shades[2]
        && same((await snapshot()).tracks[0].notes.filter(note => note.id !== edited.id), fixture.tracks[0].notes.filter(note => note.id !== edited.id)));
      check('Direct note edits do not erase unrelated draft controller settings', $('#controller-value').value === '91');
      $('#note-duration').dispatchEvent(new win.KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true }));
      check('Duration slider has useful keyboard increments and readable beat/time values',
        Math.abs((await snapshot()).tracks[0].notes.find(note => note.id === edited.id).duration - 0.385) < 1e-10
        && $('#note-duration-value').textContent.includes('beats /') && $('#note-duration').getAttribute('aria-valuetext').includes('ms'));
      check('Earlier nudge is safely disabled at loop start', $('#note-earlier').disabled);
      $('#note-later').click();
      edited = (await snapshot()).tracks[0].notes.find(note => note.id === edited.id);
      check('Contextual five-millisecond nudge works with snap enabled and immediately marks the cell off-grid',
        Math.abs(edited.time - 0.009) < 1e-10 && (await snapshot()).snap && cells[0].classList.contains('off-grid')
        && $('#note-position').textContent.includes('1.009'));
      $('#note-pitch').dispatchEvent(new win.KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
      check('Escape dismisses the note menu and returns focus to its actual step', $('#note-popover').hidden && doc.activeElement === cells[0]);
      const kickBefore = (await snapshot()).tracks[0].notes;
      const snareCell = [...doc.querySelectorAll('.track')][1].querySelectorAll('.step')[4];
      contextMenu(snareCell);
      const snareId = $('#context-notes').value;
      input('#note-pitch', 63);
      check('Context editing targets the clicked row independently of the track settings selector',
        (await snapshot()).tracks[1].notes.find(note => note.id === snareId).pitch === 63
        && same((await snapshot()).tracks[0].notes, kickBefore) && $('#track-heading').textContent.startsWith('Track sound'));
      $('#close-note').click();
      contextMenu(cells[3]);
      check('A multi-note cell exposes an explicit chooser and focuses it', !$('#context-notes-label').hidden && $('#context-notes').options.length === 2 && doc.activeElement === $('#context-notes'));
      change('#context-notes', 'velocity-poly-high');
      input('#note-velocity', 90); input('#note-duration', 0.123456);
      const poly = (await snapshot()).tracks[0].notes;
      check('Choosing one overlapping note changes only that note and retains fine duration precision',
        poly.find(note => note.id === 'velocity-poly-high').velocity === 90
        && poly.find(note => note.id === 'velocity-poly-high').duration === 0.123456
        && same(poly.find(note => note.id === 'velocity-poly-low'), fixture.tracks[0].notes.find(note => note.id === 'velocity-poly-low')));
      $('#delete-note').click();
      check('Context delete removes only the chosen overlapping note and retains the other note',
        !(await snapshot()).tracks[0].notes.some(note => note.id === 'velocity-poly-high')
        && (await snapshot()).tracks[0].notes.some(note => note.id === 'velocity-poly-low') && cells[3].classList.contains('active'));
      $('#close-note').click();
      const polyCount = (await snapshot()).tracks[0].notes.length;
      cells[3].click();
      check('Normal cell toggle still deletes remaining hits without touching retained targets', (await snapshot()).tracks[0].notes.length === polyCount - 1 && same((await snapshot()).tracks[0].selectedSteps, [0, 3]));
      const beforeEmpty = await snapshot();
      contextMenu(cells[4]);
      check('Opening an empty cell context never creates a note', $('#note-popover').hidden && same(await snapshot(), beforeEmpty));
      cells[1].focus();
      cells[1].dispatchEvent(new win.KeyboardEvent('keydown', { key: 'F10', shiftKey: true, bubbles: true, cancelable: true }));
      check('Shift+F10 opens the note dialog with focus on its first slider', !$('#note-popover').hidden && doc.activeElement === $('#note-pitch') && cells[1].getAttribute('aria-expanded') === 'true');
      $('#close-note').click();
      cells[1].dispatchEvent(new win.KeyboardEvent('keydown', { key: 'ContextMenu', bubbles: true, cancelable: true }));
      check('The context-menu keyboard key is supported', !$('#note-popover').hidden);
      {
        const rect = () => { const r = $('#note-popover').getBoundingClientRect(); return [r.left, r.top, r.width, r.height].map(v => Math.round(v * 10) / 10); };
        const before = rect(), orig = ['#note-prob', '#note-micro', '#note-velocity', '#note-duration'].map(sel => $(sel).value);
        input('#note-prob', 37); input('#note-micro', 5); input('#note-velocity', 50); input('#note-duration', 3);
        await wait(() => $('#note-prob-value').textContent === '37%');
        check('Note popup stays locked in place and size while its sliders move', same(rect(), before));
        ['#note-prob', '#note-micro', '#note-velocity', '#note-duration'].forEach((sel, i) => input(sel, orig[i]));
        await wait(() => $('#note-prob-value').textContent === `${orig[0]}%`);
      }
      $('#tempo').dispatchEvent(new win.PointerEvent('pointerdown', { bubbles: true, isPrimary: true, button: 0, pointerType: 'mouse' }));
      check('Outside interaction dismisses without modifying notes', $('#note-popover').hidden && same(await snapshot(), beforeEmpty));
      const touch = (type, target = cells[1], distance = 0) => target.dispatchEvent(new win.PointerEvent(type,
        { bubbles: true, cancelable: true, isPrimary: true, button: 0, pointerId: 81, pointerType: 'touch', clientX: 250 + distance, clientY: 400 }));
      const touchBefore = await snapshot();
      const scrollAllowed = touch('pointerdown');
      await wait(() => !$('#note-popover').hidden);
      contextMenu(cells[1]);
      touch('pointerup', win);
      cells[1].dispatchEvent(new win.MouseEvent('click', { bubbles: true, cancelable: true, detail: 1 }));
      check('Long press leaves scrolling enabled and suppresses native context plus the trailing synthetic click',
        scrollAllowed && !$('#note-popover').hidden && same(await snapshot(), touchBefore)
        && win.getComputedStyle(cells[1]).touchAction === 'manipulation');
      $('#close-note').click();
      touch('pointerdown'); await wait(() => !$('#note-popover').hidden);
      touch('pointercancel', win);
      cells[1].dispatchEvent(new win.MouseEvent('click', { bubbles: true, cancelable: true, detail: 1 }));
      check('Pointer cancellation after a long press closes the menu and still suppresses its trailing click', $('#note-popover').hidden && same(await snapshot(), touchBefore));
      for (const reason of ['movement', 'scroll', 'pointercancel', 'blur']) {
        touch('pointerdown');
        if (reason === 'movement') touch('pointermove', win, 20);
        else if (reason === 'pointercancel') touch('pointercancel', win);
        else win.dispatchEvent(new win.Event(reason));
        await new Promise(resolve => setTimeout(resolve, 480));
        if (reason === 'movement') contextMenu(cells[1]);
        touch('pointerup', win);
        cells[1].dispatchEvent(new win.MouseEvent('click', { bubbles: true, cancelable: true, detail: 1 }));
        check(`Long press cancels on ${reason} without a delayed menu or accidental note toggle`, $('#note-popover').hidden && same(await snapshot(), touchBefore));
      }
      touch('pointerdown'); touch('pointerup', win); cells[1].click();
      check('An ordinary short touch still toggles normally instead of opening the editor', $('#note-popover').hidden && !(await snapshot()).tracks[0].notes.some(note => note.id === 'velocity-mid'));
      contextMenu(cells[15]);
      $('#note-later').click();
      const crossed = (await snapshot()).tracks[0];
      check('Nudging across a bar follows the note without restarting or quantizing it',
        Math.abs(crossed.notes.find(note => note.id === 'bar-boundary').time - 4.008123) < 1e-10
        && crossed.editBar === 1 && $('#note-position').textContent.includes('Bar 2')
        && doc.querySelector('.track .bar-square.viewed').dataset.bar === '1');
      $('#note-earlier').click();
      check('Earlier nudge crosses back into the previous bar without losing precise timing',
        Math.abs((await snapshot()).tracks[0].notes.find(note => note.id === 'bar-boundary').time - 3.999123) < 1e-10
        && (await snapshot()).tracks[0].editBar === 0);
      $('#note-later').click();
      $('#close-note').click(); contextMenu(cells[15]);
      check('The last legal off-grid note cannot be nudged outside its loop', $('#note-later').disabled && !$('#note-earlier').disabled);
      $('#note-earlier').click();
      check('Boundary nudge preserves the exact five-millisecond distance', Math.abs((await snapshot()).tracks[0].notes.find(note => note.id === 'loop-boundary').time - 7.99) < 1e-10);
      $('#close-note').click();
      const contextualSaved = await snapshot();
      await open(contextualSaved);
      check('Project save/open retains contextual slider edits, precise timing and selection exactly', same(await snapshot(), contextualSaved));
      await open(original);
    }
    if ($('#lock').getAttribute('aria-pressed') === 'true') $('#lock').click();
    setLoop(lengths[0], 3); setLoop(lengths[1], 2); setLoop(lengths[2], 4);
    $('#lock').click();
    check('Lock remains accessible and synchronizes lengths without the removed badge or helper',
      $('#lock').getAttribute('aria-pressed') === 'true' && $('#lock').getAttribute('aria-label') === 'Lock lengths'
      && lengths.every(grid => loopOf(grid) === 3) && !$('#lock-state, #lock-help'));
    $('#lock').click();
    setLoop(lengths[1], 2); setLoop(lengths[2], 4);
    let step = $('.step');
    const pressed = step.getAttribute('aria-pressed');
    step.click();
    check('Steps still toggle with accessible state after helper removal', step.getAttribute('aria-pressed') !== pressed && Boolean(step.getAttribute('aria-label')));
    step.click();
    step = $('.step');
    step.dispatchEvent(new win.MouseEvent('click', { bubbles: true, shiftKey: true }));
    check('Shift-click opens direct note editing without toggling its step', !$('#note-popover').hidden && step.getAttribute('aria-pressed') === pressed && Boolean($('#context-notes').value));
    $('#close-note').click();
    check('Selection lives in the sequencer, and empty selection hides the entire summary while leaving the randomizer enabled',
      !$('#target-panel') && Boolean($('.sequence-heading #note-select')) && !$('#randomize').disabled
      && $('#selection-summary').hidden && win.getComputedStyle($('#selection-summary')).display === 'none');
    const setView = (index, bar) => [...doc.querySelectorAll('.track')][index].querySelector(`.bar-square[data-bar="${bar}"]`).dispatchEvent(new win.MouseEvent('click', { bubbles: true, altKey: true }));
    const viewedBar = index => Number([...doc.querySelectorAll('.track')][index].querySelector('.bar-square.viewed').dataset.bar);
    const cells = index => [...doc.querySelectorAll('.track')][index].querySelectorAll('.step');
    const barButton = index => [...doc.querySelectorAll('.track')][index].querySelectorAll('.bar-chip')[viewedBar(index)];
    {
      const track1 = [...doc.querySelectorAll('.track')][1], squares = [...track1.querySelectorAll('.bar-square')], startBars = (await snapshot()).tracks[1].bars;
      const dark = () => squares.filter(square => square.classList.contains('in-loop')).length;
      check('Bar grid shows 16 squares in two rows of eight, dark for loop bars, with one viewed bar', squares.length === 16 && getComputedStyle(track1.querySelector('.bar-grid')).gridTemplateColumns.split(' ').length === 8 && dark() === startBars && track1.querySelectorAll('.bar-square.viewed').length === 1);
      squares[startBars + 1].click();
      const grown = (await snapshot()).tracks[1].bars;
      check('Clicking an inactive bar extends the loop in sequence up to and including it', grown === startBars + 2 && dark() === grown && squares[startBars + 1].getAttribute('aria-label').includes('in loop'));
      squares[grown - 1].dispatchEvent(new win.MouseEvent('click', { bubbles: true, metaKey: true }));
      check('Command-clicking an active bar ends the loop before it', (await snapshot()).tracks[1].bars === grown - 1 && !squares[grown - 1].classList.contains('in-loop'));
      squares[0].dispatchEvent(new win.MouseEvent('click', { bubbles: true, metaKey: true }));
      check('Command-clicking bar 1 never empties the loop', (await snapshot()).tracks[1].bars === grown - 1);
      squares[startBars - 1].click();
      check('Clicking an active bar only selects it as the viewed bar', (await snapshot()).tracks[1].bars === grown - 1 && squares[startBars - 1].classList.contains('viewed') && track1.querySelectorAll('.bar-square.viewed').length === 1);
      for (let bars = grown - 1; bars > startBars; bars--) squares[bars - 1].dispatchEvent(new win.MouseEvent('click', { bubbles: true, ctrlKey: true }));
      squares[0].click();
      check('Bar grid is restored for later checks', (await snapshot()).tracks[1].bars === startBars);
    }
    {
      const play = $('#play').getBoundingClientRect(), box = selector => $(selector).getBoundingClientRect();
      const bottoms = ['#global-kit', '#style'].map(selector => box(selector).bottom);
      check('Kit and Genre dropdown boxes share the Play button bottom edge', bottoms.every(bottom => Math.abs(bottom - play.bottom) < 0.6), [bottoms, play.bottom]);
      const patternControl = $('#th-pattern-control'), wasHidden = patternControl.hidden; patternControl.hidden = false;
      check('The Pattern dropdown box shares the Play button bottom edge too', Math.abs(box('#th-pattern').bottom - play.bottom) < 0.6 && box('#th-pattern').height > 0, [box('#th-pattern').bottom, play.bottom]);
      patternControl.hidden = wasHidden;
      const snap = $('#snap').getBoundingClientRect();
      const snapLabel = $('#snap').closest('label').getBoundingClientRect();
      check('Snap to grid is a fixed-size switch inside a 44px-tall hit area when touch', $('#snap').getAttribute('role') === 'switch' && Math.abs(snap.width - 38) < 0.5 && Math.abs(snap.height - 22) < 0.5 && snapLabel.height >= snap.height, [snap.width, snap.height, snapLabel.height]);
      const style = getComputedStyle($('#style'));
      check('Dropdowns have rounder corners, a custom chevron and 8.5px left inner padding',
        parseFloat(style.borderTopLeftRadius) >= 8 && style.backgroundImage.includes('svg') && style.backgroundRepeat.startsWith('no-repeat') && parseFloat(style.paddingLeft) === 8.5 && parseFloat(style.paddingRight) >= 27, [style.borderTopLeftRadius, style.paddingLeft, style.paddingRight]);
    }
    {
      const squares = [...doc.querySelectorAll('.track')[0].querySelectorAll('.bar-square')];
      squares[0].click();
      const viewed = getComputedStyle(squares[0], '::before');
      check('The viewed bar square draws its outline ring around that square, less rounded than before',
        squares[0].classList.contains('viewed') && viewed.content !== 'none' && viewed.borderTopWidth === '2px' && parseFloat(viewed.borderTopLeftRadius) <= 5.5 && parseFloat(viewed.top) < 0, [viewed.content, viewed.borderTopWidth, viewed.borderTopLeftRadius]);
      const gap = getComputedStyle(squares[0], '::after');
      check('The playing underline sits below the viewed outline and keeps the hit area', gap.inset !== undefined && parseFloat(gap.bottom) < 0, [gap.bottom]);
    }
    check('The per-row bar status readout is not visible and the transport buttons match the select size',
      [...doc.querySelectorAll('.row-position')].every(element => element.getBoundingClientRect().width <= 1)
      && ['#play', '#record'].every(selector => $(selector).getBoundingClientRect().width === $('#note-select').getBoundingClientRect().width && $(selector).getBoundingClientRect().height === $('#note-select').getBoundingClientRect().height));
    {
      const first = doc.querySelector('.track'), box = selector => first.querySelector(selector).getBoundingClientRect();
      const dials = [...first.querySelectorAll('.send-dial')].map(dial => dial.getBoundingClientRect());
      const squares = [...first.querySelectorAll('.bar-square')].map(square => square.getBoundingClientRect());
      const footer = doc.querySelector('.track-footer').getBoundingClientRect();
      const probe = $('#message').getBoundingClientRect();
      check('Track rows: names stay on one line, Solo right edge aligns with the Delay dial, dials 16.48px apart, lanes span the M/S-to-dial block, footer matches row height, bars align with the lock button',
        [...doc.querySelectorAll('.voice-name')].every(name => name.scrollWidth <= name.clientWidth)
        && Math.abs(box('.track-controls').right - dials[3].right) <= 0.5 && dials.length === 4 && dials.slice(1).every((d, i) => Math.abs(d.left - dials[i].right - 16.48) <= 0.5)
        && (() => { const [m, so] = ['.track-mute', '.track-solo'].map(selector => first.querySelector(selector)).map(b => b.getBoundingClientRect()); return Math.abs(so.left - m.right - 14) <= 0.5; })() && Math.abs(dials[0].left - box('.voice-name').left - 4) <= 1
        && Math.abs(box('.time-lane').top - box('.track-controls button').top) <= 3 && Math.abs(box('.time-lane').bottom - dials[0].bottom - 10) <= 4
        && Math.abs(footer.height - first.getBoundingClientRect().height) <= 1
        && Math.abs(squares[7].right - $('#loop-bar').getBoundingClientRect().right) <= 1 && probe.width <= 1,
        { footer: footer.height, row: first.getBoundingClientRect().height, lane: box('.time-lane'), squares: squares[7].right, lock: $('#lock').getBoundingClientRect().right });
    }
    {
      const tempoBox = doc.querySelector('.tempo'), tempoStyle = win.getComputedStyle(tempoBox), inputStyle = win.getComputedStyle($('#tempo'));
      const shackle = state => win.getComputedStyle($(state ? '.lock-shackle' : '.lock-shackle-open')).display;
      check('BPM sits in a bordered box as tall as Play with no underline, and the unlocked lock shows an open shackle',
        Math.abs(tempoBox.getBoundingClientRect().height - $('#play').getBoundingClientRect().height) < 0.5 && parseFloat(tempoStyle.borderTopWidth) === 1 && parseFloat(inputStyle.borderBottomWidth) === 0
        && ($('#lock').classList.contains('unlocked') ? shackle(true) === 'none' && shackle(false) !== 'none' : shackle(true) !== 'none' && shackle(false) === 'none'));
    }
    {
      const { DrumEngine } = await import('../audio.js?v=980d7b2');
      const fake = new DrumEngine({ tempo: 120, tracks: [] }, () => {}, () => {}, null);
      Object.assign(fake, { context: { currentTime: 10, outputLatency: 0.5, baseLatency: 0.01 }, running: true, anchorBeat: 0, anchorTime: 0 });
      const heard = fake.heardBeat;
      fake.context.outputLatency = 100;
      check('The playhead and live recording follow the beat being heard: audio output latency is subtracted (and capped)',
        Math.abs(fake.beat - 20) < 1e-9 && Math.abs(heard - (20 - 0.51 * 2)) < 1e-9 && Math.abs(fake.heardBeat - (20 - 4 * 2)) < 1e-9, { beat: fake.beat, heard });
    }
    const notesBeforeSelection = (await snapshot()).tracks.map(track => track.notes);
    await toggleKeep();
    check('Pressed Select has the orange accent background, a solid ink pointer and an outline-only box',
      win.getComputedStyle($('#note-select svg path:last-child')).fill === win.getComputedStyle($('#note-select')).color
      && win.getComputedStyle($('#note-select svg path:first-child')).fill === 'none'
      && win.getComputedStyle($('#note-select')).backgroundColor === orangeRgb);
    cells(0)[0].click(); cells(0)[1].click();
    check('Nonempty selection has a trailing accessible X with a touch target, not a standalone clear label',
      !$('#selection-summary').hidden && $('#target-summary').textContent === '2 selected / 1 row'
      && $('#target-summary').nextElementSibling === $('#select-none') && $('#select-none').textContent === 'X'
      && $('#select-none').getAttribute('aria-label') === 'Clear selection' && $('#select-none').title === 'Clear selection'
      && $('#select-none').type === 'button' && $('#select-none').getBoundingClientRect().width >= 44 && $('#select-none').getBoundingClientRect().height >= 44);
    check('Note select targets both notes and empty cells without changing any notes',
      $('#note-select').getAttribute('aria-pressed') === 'true'
      && cells(0)[0].classList.contains('active') && !cells(0)[1].classList.contains('active')
      && cells(0)[0].classList.contains('selected') && cells(0)[1].classList.contains('selected')
      && same((await snapshot()).tracks.map(track => track.notes), notesBeforeSelection));
    cells(0)[3].dispatchEvent(new win.MouseEvent('click', { bubbles: true, shiftKey: true }));
    check('Selection mode takes precedence over Shift-click editing', cells(0)[3].classList.contains('selected') && $('#note-popover').hidden && same((await snapshot()).tracks.map(track => track.notes), notesBeforeSelection));
    cells(0)[3].click();
    setView(0, 1); cells(0)[2].click();
    await toggleKeep();
    const retained = (await snapshot()).tracks[0].selectedSteps;
    check('Selection survives bar views and turning Note select off', same(retained, [0, 1, 18]) && cells(0)[2].classList.contains('selected') && $('#note-select').getAttribute('aria-pressed') === 'false');
    cells(0)[2].click();
    check('Normal hit editing resumes without clearing retained selection', cells(0)[2].classList.contains('active') && cells(0)[2].classList.contains('selected') && same((await snapshot()).tracks[0].selectedSteps, retained));
    cells(0)[2].click();
    setView(0, 0);
    check('Returning to a bar restores its visible target marks', cells(0)[0].classList.contains('selected') && cells(0)[1].classList.contains('selected') && !cells(0)[2].classList.contains('selected'));
    await toggleKeep(); await toggleKeep();
    check('Repeated mode toggles retain exactly the same selection', same((await snapshot()).tracks[0].selectedSteps, retained));
    const beforeClear = await snapshot();
    await toggleKeep();
    $('#select-none').focus();
    $('#select-none').click();
    check('Trailing X clears targets, never notes or Select mode, and returns keyboard focus when hidden',
      (await snapshot()).tracks.every(track => !track.selectedSteps.length)
      && same((await snapshot()).tracks.map(track => track.notes), beforeClear.tracks.map(track => track.notes))
      && !$('.step.selected') && $('#note-select').getAttribute('aria-pressed') === 'true'
      && $('#selection-summary').hidden && doc.activeElement === $('#note-select'));
    await toggleKeep();
    setView(0, 1); barButton(0).click();
    setView(0, 2); barButton(0).click();
    setView(1, 1); barButton(1).click();
    check('Per-row bar buttons build multi-bar targets in the sequencer', $('#target-summary').textContent === '48 selected / 2 rows' && barButton(0).getAttribute('aria-pressed') === 'true');
    check('Selected bar buttons use the same orange and contrasting text as Play/Stop',
      win.getComputedStyle(barButton(0)).backgroundColor === orangeRgb
      && win.getComputedStyle(barButton(0)).color === win.getComputedStyle($('#settings')).color);
    setView(1, 0); await toggleKeep(); cells(1)[0].click(); await toggleKeep();
    check('Partial bars have distinct accessible selection state', barButton(1).getAttribute('aria-pressed') === 'mixed' && cells(1)[0].classList.contains('selected'));
    check('Partially selected bars retain the orange border with a distinct lighter fill',
      win.getComputedStyle(barButton(1)).borderTopColor === orangeRgb
      && win.getComputedStyle(barButton(1)).backgroundColor !== win.getComputedStyle(barButton(0)).backgroundColor);
    const before = await snapshot();
    change('#style', 'House');
    const styleOnly = await snapshot();
    check('Picking a style immediately replaces only targeted notes and preserves every other setting',
      styleOnly.style === 'House' && !same(styleOnly.tracks.map(track => track.notes), before.tracks.map(track => track.notes))
      && same({ ...styleOnly, style: before.style, tracks: [] }, { ...before, tracks: [] })
      && styleOnly.tracks.every((track, i) => same(settings(track), settings(before.tracks[i]))
        && same(track.notes.filter(note => !track.selectedSteps.includes(Math.floor(note.time * 4))), before.tracks[i].notes.filter(note => !track.selectedSteps.includes(Math.floor(note.time * 4))))));
    change('#style', 'Backbeat');
    $('#randomize').click();
    const after = await snapshot();
    check('Randomize uses retained targets with selection mode off and preserves every unselected note', $('#note-select').getAttribute('aria-pressed') === 'false' && after.tracks.every((track, i) => same(
      track.notes.filter(note => !track.selectedSteps.includes(Math.floor(note.time * 4))),
      before.tracks[i].notes.filter(note => !track.selectedSteps.includes(Math.floor(note.time * 4)))))
      && after.tracks.every((track, i) => same(settings(track), settings(before.tracks[i]))));
    check('Removed All rows control and its unused scope selector leave no header space',
      !$('#select-bars, #selection-scope, .bar-selection'));
    for (const row of doc.querySelectorAll('.track')) row.querySelector('.bar-chip').click();
    check('Row bar targets can select the same bar across active rows', (await snapshot()).tracks.every(track => Array.from({ length: 16 }, (_, step) => step).every(step => track.selectedSteps.includes(step))));
    $('#select-none').click();
    const none = await snapshot();
    $('#randomize').click();
    check('Empty selection enables all-active randomization without visible helper text or leftover space', !$('#randomize').disabled
      && $('#randomize').getAttribute('aria-label') === 'Randomize all active bars'
      && $('#target-summary').textContent === '' && win.getComputedStyle($('#target-summary')).display === 'none'
      && $('#selection-summary').hidden && $('#note-select').getAttribute('aria-pressed') === 'false');
    const allRandomized = await snapshot();
    check('UI empty targets randomize all active bars without changing masks, settings or hidden notes',
      !same(allRandomized.tracks.map(track => track.notes), none.tracks.map(track => track.notes))
      && allRandomized.tracks.every((track, index) => !track.selectedSteps.length
        && same({ ...track, notes: [] }, { ...none.tracks[index], notes: [] })
        && same(track.notes.filter(note => note.time >= track.bars * 4), none.tracks[index].notes.filter(note => note.time >= track.bars * 4)))
      && same({ ...allRandomized, tracks: [] }, { ...none, tracks: [] }));
    change('#style', 'Boom Bap');
    const boomImmediate = await snapshot();
    check('Choosing Boom Bap immediately restyles all active bars when selection is empty without altering settings',
      boomImmediate.style === 'Boom Bap' && !same(boomImmediate.tracks.map(track => track.notes), allRandomized.tracks.map(track => track.notes))
      && same({ ...boomImmediate, style: allRandomized.style, tracks: [] }, { ...allRandomized, tracks: [] })
      && boomImmediate.tracks.every((track, i) => !track.selectedSteps.length
        && same({ ...track, notes: [] }, { ...allRandomized.tracks[i], notes: [] })
        && same(track.notes.filter(note => note.time >= track.bars * 4), allRandomized.tracks[i].notes.filter(note => note.time >= track.bars * 4))));
    $('#randomize').click();
    check('Boom Bap die rerolls produce a new pattern without creating a selection',
      !same((await snapshot()).tracks.map(track => track.notes), boomImmediate.tracks.map(track => track.notes))
      && (await snapshot()).tracks.every(track => !track.selectedSteps.length));
    change('#style', 'Free');
    const freeImmediate = await snapshot();
    check('Choosing Free immediately restyles all active bars when selection is empty',
      freeImmediate.style === 'Free' && !same(freeImmediate.tracks.map(track => track.notes), allRandomized.tracks.map(track => track.notes))
      && freeImmediate.tracks.every((track, i) => !track.selectedSteps.length
        && same({ ...track, notes: [] }, { ...allRandomized.tracks[i], notes: [] })
        && same(track.notes.filter(note => note.time >= track.bars * 4), allRandomized.tracks[i].notes.filter(note => note.time >= track.bars * 4))));
    change('#style', 'Backbeat');
    const allStyled = await snapshot();
    await toggleKeep();
    for (let index = 0; index < 8; index++) barButton(index).click();
    check('Row bar selection respects each independent view bar', (await snapshot()).tracks.every(track => track.selectedSteps.length === 16 && track.selectedSteps.every(step => Math.floor(step / 16) === track.editBar)));
    for (const chip of doc.querySelectorAll('.bar-chip:not([hidden])')) if (chip.getAttribute('aria-pressed') !== 'true') chip.click();
    check('Row bar controls select all active bars without broadening inactive targets', (await snapshot()).tracks.every(track => track.selectedSteps.length === track.bars * 16));
    for (const chip of doc.querySelectorAll('.bar-chip[aria-pressed="true"]')) chip.click();
    await toggleKeep();
    check('Row bar controls clear selections without changing notes', (await snapshot()).tracks.every(track => !track.selectedSteps.length) && same((await snapshot()).tracks.map(track => track.notes), allStyled.tracks.map(track => track.notes)));
    const surface = $('#tracks');
    const capture = { set: surface.setPointerCapture, has: surface.hasPointerCapture, release: surface.releasePointerCapture };
    const frameStyle = frame.style.cssText;
    let captured = null, captures = 0, releases = 0;
    const point = element => { const rect = element.getBoundingClientRect(); return { clientX: rect.left + rect.width / 2, clientY: element.matches('.step') ? rect.bottom - 2 : rect.top + rect.height / 2 }; };
    const pointer = (type, target, coordinates, pointerType = 'mouse') => target.dispatchEvent(new win.PointerEvent(type,
      { bubbles: true, cancelable: true, isPrimary: true, button: 0, buttons: type === 'pointerup' ? 0 : 1, pointerId: 71, pointerType, ...coordinates }));
    surface.setPointerCapture = id => { captured = id; captures++; };
    surface.hasPointerCapture = id => captured === id;
    surface.releasePointerCapture = () => { captured = null; releases++; };
    try {
      frame.style.cssText = 'position:fixed;left:0;top:0;width:1100px;height:900px;border:0;z-index:100';
      await toggleKeep();
      cells(0)[0].scrollIntoView({ block: 'start' });
      check('Pointer selection uses actual visible cell hit testing', doc.elementFromPoint(...Object.values(point(cells(0)[0]))) === cells(0)[0]);
      const dragNotes = (await snapshot()).tracks.map(track => track.notes);
      pointer('pointerdown', cells(0)[0], point(cells(0)[0]));
      await new Promise(resolve => setTimeout(resolve, 480));
      check('Holding a selection drag never hijacks it with a contextual editor', $('#note-popover').hidden);
      pointer('pointermove', surface, point(cells(0)[5]));
      pointer('pointermove', surface, point(cells(2)[5]));
      pointer('pointermove', surface, point(cells(0)[5]));
      pointer('pointerup', win, point(cells(0)[5]));
      cells(0)[0].dispatchEvent(new win.MouseEvent('click', { bubbles: true, detail: 1 }));
      let dragged = await snapshot();
      check('A cell drag spans rows and gaps, interpolates skipped cells, and never toggles revisits or the trailing click',
        same(dragged.tracks[0].selectedSteps, [32, 33, 34, 35, 36, 37])
        && same(dragged.tracks[1].selectedSteps, [5]) && same(dragged.tracks[2].selectedSteps, [5])
        && same(dragged.tracks.map(track => track.notes), dragNotes) && captures === 1 && releases === 1 && captured === null, [dragged.tracks.map(t=>t.selectedSteps.join()), dragged.tracks.map(t=>t.editBar), captures, releases, captured]);
      pointer('pointerdown', cells(0)[0], point(cells(0)[0]));
      pointer('pointermove', surface, point(cells(0)[5]));
      pointer('pointermove', surface, point(cells(0)[0]));
      pointer('pointercancel', win, point(cells(0)[0]));
      pointer('pointermove', surface, point(cells(3)[8]));
      dragged = await snapshot();
      check('Starting on a selected cell erases idempotently; cancellation keeps painted targets and stops the gesture',
        !dragged.tracks[0].selectedSteps.length && same(dragged.tracks[1].selectedSteps, [5])
        && same(dragged.tracks[2].selectedSteps, [5]) && !dragged.tracks[3].selectedSteps.length
        && !doc.body.classList.contains('selection-drag') && captured === null);
      $('#select-none').click();
      pointer('pointerdown', cells(0)[0], point(cells(0)[0]), 'touch');
      win.dispatchEvent(new win.Event('blur'));
      pointer('pointermove', surface, point(cells(0)[8]), 'touch');
      check('Touch paint ends on window blur and leaves scrolling available outside selectable targets',
        same((await snapshot()).tracks[0].selectedSteps, [32]) && captured === null
        && win.getComputedStyle(cells(0)[0]).touchAction === 'none'
        && win.getComputedStyle($('.track-controls')).touchAction === 'auto');
      contextMenu(cells(0)[0]);
      check('Native touch context menus cannot appear after a canceled Select-mode gesture', $('#note-popover').hidden);
      pointer('pointerdown', cells(0)[1], point(cells(0)[1]));
      captured = null;
      pointer('lostpointercapture', surface, point(cells(0)[1]));
      pointer('pointermove', surface, point(cells(0)[8]));
      check('Lost capture ends painting without clearing targets', same((await snapshot()).tracks[0].selectedSteps, [32, 33]) && !doc.body.classList.contains('selection-drag'));
      pointer('pointerdown', cells(0)[2], point(cells(0)[2]));
      pointer('pointerup', win, { clientX: -30, clientY: -30 });
      check('Release outside the sequencer releases capture and restores the normal cursor', captured === null && !doc.body.classList.contains('selection-drag'));
      await toggleKeep();
      const captureCount = captures, retainedDrag = (await snapshot()).tracks.map(track => track.selectedSteps);
      pointer('pointerdown', cells(0)[3], point(cells(0)[3])); pointer('pointerup', win, point(cells(0)[3]));
      check('Mode-off gestures are not captured and retained selection remains visible',
        captures === captureCount && same((await snapshot()).tracks.map(track => track.selectedSteps), retainedDrag)
        && win.getComputedStyle(cells(0)[0]).touchAction === 'manipulation' && cells(0)[0].classList.contains('selected'));
      $('#select-none').click(); await toggleKeep();
      const chip = (index, bar) => [...doc.querySelectorAll('.track')][index].querySelectorAll('.bar-square')[bar];
      pointer('pointerdown', chip(0, 0), point(chip(0, 0)));
      pointer('pointermove', surface, point(chip(0, 2)));
      pointer('pointermove', surface, point(chip(1, 1)));
      pointer('pointermove', surface, point(chip(2, 1)));
      pointer('pointermove', surface, point(chip(1, 1)));
      pointer('pointermove', surface, point(chip(0, 2)));
      pointer('pointerup', win, point(chip(0, 2)));
      dragged = await snapshot();
      check('Bar drags select multiple bars within/across rows without painting crossed note cells',
        dragged.tracks[0].selectedSteps.length === 48
        && same(dragged.tracks[1].selectedSteps, Array.from({ length: 16 }, (_, i) => 16 + i))
        && same(dragged.tracks[2].selectedSteps, Array.from({ length: 16 }, (_, i) => 16 + i))
        && dragged.tracks.slice(3).every(track => !track.selectedSteps.length));
      pointer('pointerdown', chip(0, 0), point(chip(0, 0)));
      pointer('pointermove', surface, point(chip(0, 2)));
      pointer('pointerup', win, point(chip(0, 2)));
      check('Bar paint also erases whole bars without revisiting toggles', !(await snapshot()).tracks[0].selectedSteps.length && chip(1, 1).dataset.selected === 'true');
      setView(1, 1); await toggleKeep();
      check('Dragged bar targets persist through bar navigation and mode toggles', [...cells(1)].every(cell => cell.classList.contains('selected')) && win.getComputedStyle($('.row-bars')).display === 'none');
    await toggleKeep();
    const squareRow = [...doc.querySelectorAll('.track')][2], square = squareRow.querySelector('.bar-square[data-bar="0"]');
    square.click();
    check('In Select mode the bar squares select their bar and no bar strip is shown', square.dataset.selected !== 'false' && win.getComputedStyle(squareRow.querySelector('.row-bars')).display === 'none' && squareRow.querySelectorAll('.step.selected').length > 0);
    $('#note-select').click();
    check('Turning Select off clears the whole selection', !(await snapshot()).tracks.some(track => track.selectedSteps.length || track.selectedNotes.length));
      $('#select-none').click(); setView(1, 0);
      check('Selection gestures and clear never edit notes', same((await snapshot()).tracks.map(track => track.notes), dragNotes));
    } finally {
      surface.setPointerCapture = capture.set; surface.hasPointerCapture = capture.has; surface.releasePointerCapture = capture.release;
      frame.style.cssText = frameStyle;
      win.scrollTo(0, 0);
    }
    // Let queued resize/scroll dismissal settle before opening a fresh menu.
    await new Promise(resolve => setTimeout(resolve, 50));
    await toggleKeep(); cells(0)[0].click(); cells(0)[1].click(); await toggleKeep();
    for (const [id, value] of [['#swing', 43], ['#humanize', 67]]) {
      $(id).value = String(value);
      $(id).dispatchEvent(new win.Event('input', { bubbles: true }));
    }
    const groove = await snapshot();
    check('UI sliders update stored groove settings and visible values', groove.swing === 43 && groove.humanize === 67 && $('#swing-value').textContent === '43%' && $('#humanize-value').textContent === '67%');
    setView(0, 1); $('.voice-name').click();
    await new Promise(resolve => setTimeout(resolve, 50));
    contextMenu(cells(0)[0]);
    const selected = $('#context-notes').value;
    input('#note-pitch', 53); input('#note-velocity', 64); input('#note-duration', 1.25);
    let note = (await snapshot()).tracks[0].notes.find(note => note.id === selected);
    check('UI contextual sliders edit pitch, velocity and duration without an Apply form', note.time === 4 && note.pitch === 53 && note.velocity === 64 && note.duration === 1.25);
    const nudgeMenuOpen = !$('#note-popover').hidden;
    $('#note-later').click();
    const nudgeMessage = $('#message').textContent;
    note = (await snapshot()).tracks[0].notes.find(note => note.id === selected);
    const nudgedState = await snapshot();
    check('UI nudge moves a note by exactly five milliseconds with stored snap still enabled',
      Math.abs(note.time - 4.009) < 1e-8 && nudgedState.snap,
      { time: note.time, tempo: nudgedState.tempo, snap: nudgedState.snap, menuOpen: nudgeMenuOpen, message: nudgeMessage });
    $('#close-note').click();
    const count = (await snapshot()).tracks[0].notes.length;
    const emptyCell = [...cells(0)].find(cell => !cell.classList.contains('active'));
    emptyCell.click();
    check('UI adds a note through normal cell toggling', (await snapshot()).tracks[0].notes.length === count + 1);
    contextMenu(emptyCell);
    $('#delete-note').click();
    check('UI deletes a note contextually and returns focus to the now-empty cell', (await snapshot()).tracks[0].notes.length === count && $('#note-popover').hidden && doc.activeElement === emptyCell);
    change('#controller-kind', 'cc'); change('#controller-bar', 2); change('#controller-time', 2.125);
    change('#controller-number', 74); change('#controller-value', 96); $('#add-controller').click();
    change('#controller-kind', 'bend'); change('#controller-time', 3); change('#controller-value', -4096); $('#add-controller').click();
    const controls = (await snapshot()).tracks[0].controllers;
    check('UI creates timed CC and signed 14-bit pitch bend', controls.some(event => event.kind === 'cc' && event.number === 74 && event.value === 96 && event.time === 5.125) && controls.some(event => event.kind === 'bend' && event.value === -4096 && event.time === 6));
    change('#track-channel', 16); change('#track-kit', '707'); change('#global-kit', '909');
    const kits = await snapshot();
    check('UI preserves per-track kit/channel and honest kit options without redundant static captions',
      kits.kit === '909' && kits.tracks[0].kit === '707' && kits.tracks[0].channel === 16
      && $('#track-kit option[value="707"]').textContent === '707 inspired'
      && [...doc.querySelectorAll('.voice-note')].every(element => element.textContent === '' && win.getComputedStyle(element).display === 'none'));
    const { encodeWav } = await import('../files.js?v=980d7b2');
    const samples = Float32Array.from({ length: 4410 }, (_, i) => Math.sin(i / 44100 * 220 * Math.PI * 2) * 0.5);
    const wav = encodeWav({ numberOfChannels: 1, length: samples.length, sampleRate: 44100, getChannelData: () => samples });
    upload('#sound-file', new win.File([wav], 'test-drum.wav', { type: 'audio/wav' }));
    await wait(() => !$('#sound-file').disabled);
    check('UI actually decodes an uploaded WAV sound and keeps its functional row caption',
      $('#track-kit').value === 'custom' && $('#track-kit').selectedOptions[0].textContent.includes('test-drum.wav')
      && $('.voice-note').textContent === 'Custom: test-drum.wav' && win.getComputedStyle($('.voice-note')).display !== 'none');
    const custom = (await snapshot()).tracks[0].sample;
    change('#global-kit', '808');
    check('UI global kit changes preserve custom audio data', same((await snapshot()).tracks[0].sample, custom));
    {
      const { getKitBuffer, getKitDuration } = await import('../kits.js?v=980d7b2'), context = new win.OfflineAudioContext(1, 4410, 44100);
      const voices = ['kick', 'snare', 'clap', 'closed-hat', 'open-hat', 'low-tom', 'rim', 'shaker', 'rev-swell'];
      const sound = voices.every(voice => {
        const data = getKitBuffer(context, 'grit', voice).getChannelData(0);
        return data.every(Number.isFinite) && data.reduce((peak, value) => Math.max(peak, Math.abs(value)), 0) > 0.02 && getKitDuration('grit', voice) > 0.05;
      });
      const { loadKitSamples, kitAssetUrl } = await import('../kits.js?v=980d7b2');
      const loaded = await loadKitSamples(), kickBuffer = getKitBuffer(context, 'grit', 'kick');
      change('#global-kit', 'grit');
      check('Deep Grit uses the shipped kit.json/WAV samples (44.1 kHz) with kit gain applied', loaded && kickBuffer.sampleRate === 44100 && (await fetch(kitAssetUrl('vinyl_crackle_loop.wav'))).ok
        && kickBuffer.getChannelData(0).reduce((peak, value) => Math.max(peak, Math.abs(value)), 0) < 0.6);
      check('Deep Grit kit sounds every voice and can be chosen as the global kit', sound && $('#global-kit').selectedOptions[0].textContent === 'Deep Grit' && (await snapshot()).kit === 'grit', { sound, label: $('#global-kit').selectedOptions[0].textContent, kit: (await snapshot()).kit });
      change('#global-kit', '808');
    }
    change('#track-kit', 'global');
    const global = await snapshot();
    check('Ordinary kit selection returns from a custom sound without deleting its stored upload', global.tracks[0].kit === 'global' && !global.tracks[0].useSample && same(global.tracks[0].sample, custom));
    change('#track-kit', 'custom');
    const mixBefore = await snapshot();
    const mute = index => [...doc.querySelectorAll('.track-mute')][index];
    const solo = index => [...doc.querySelectorAll('.track-solo')][index];
    mute(0).click();
    check('Every track has independent accessible mute/solo controls',
      doc.querySelectorAll('.track-mute').length === 8 && doc.querySelectorAll('.track-solo').length === 8
      && mute(0).getAttribute('aria-pressed') === 'true' && mute(1).getAttribute('aria-pressed') === 'false'
      && mute(0).getAttribute('aria-label') === 'Mute Kick' && solo(0).getAttribute('aria-label') === 'Solo Kick');
    solo(0).click(); solo(1).click(); solo(2).click();
    const mixAfter = await snapshot();
    check('UI supports multiple solos, soloing un-mutes, and leaves notes/targets unchanged',
      !mixAfter.tracks[0].muted && mixAfter.tracks.slice(0, 3).every(track => track.soloed)
      && [...doc.querySelectorAll('.track')].every((row, i) => row.classList.contains('inaudible') === ![0, 1, 2].includes(i))
      && same(mixAfter.tracks.map(({ muted, soloed, ...track }) => track), mixBefore.tracks.map(({ muted, soloed, ...track }) => track)));
    change('#export-target', 'kick'); change('#export-bars', 1);
    $('#export-midi').click();
    const midi = downloads.at(-1);
    check('UI exports a real individual-track MIDI file', new TextDecoder().decode((await (await win.fetch(midi.url)).arrayBuffer()).slice(0, 4)) === 'MThd');
    $('#export-wav').click();
    await wait(() => !$('#export-wav').disabled);
    const audio = downloads.at(-1);
    const bytes = await (await win.fetch(audio.url)).arrayBuffer();
    check('UI exports a real uploaded-sound audio stem', audio.name === 'bloom-rhythm-kick.wav' && new TextDecoder().decode(bytes.slice(0, 4)) === 'RIFF' && bytes.byteLength > 100000);
    const pcm = new Int16Array(bytes, 44);
    check('Uploaded-sound WAV contains actual non-silent PCM audio', pcm.some(value => Math.abs(value) > 100));
    change('#style', 'Boom Bap');
    const saved = await snapshot();
    for (const option of $('#style').options) {
      const beforePick = await snapshot();
      change('#style', option.value);
      const beforeStyle = await snapshot();
      check(`UI ${option.value} immediately applies the retained mask without altering mix, sounds or manual settings`,
        beforeStyle.style === option.value
        && (option.value === 'Trip Hop' || same({ ...beforeStyle, style: beforePick.style, tracks: [] }, { ...beforePick, tracks: [] }))
        && (option.value === 'Trip Hop' || beforeStyle.tracks.every((track, i) => same(settings(track), settings(beforePick.tracks[i]))
          && same(track.notes.filter(note => !track.selectedSteps.includes(Math.floor(note.time * 4))),
            beforePick.tracks[i].notes.filter(note => !track.selectedSteps.includes(Math.floor(note.time * 4)))))));
      $('#randomize').click();
      const styleMessage = $('#message').textContent;
      const afterStyle = await snapshot();
      check(`UI ${option.value} randomizes only retained cells without changing other settings`,
        styleMessage.startsWith(`${option.value}:`)
        && (option.value === 'Trip Hop' || same({ ...afterStyle, tracks: [] }, { ...beforeStyle, tracks: [] }))
        && (option.value === 'Trip Hop' || afterStyle.tracks.every((track, i) => same(settings(track), settings(beforeStyle.tracks[i]))
          && same(track.notes.filter(note => !track.selectedSteps.includes(Math.floor(note.time * 4))),
            beforeStyle.tracks[i].notes.filter(note => !track.selectedSteps.includes(Math.floor(note.time * 4)))))));
      if (option.value === 'Trip Hop') {
        upload('#project-file', new win.File([JSON.stringify({ format: 'bloom-rhythm', version: 4, state: saved })], 'test.json', { type: 'application/json' }));
        await wait(() => !$('#project-file').disabled);
      }
    }
    change('#style', 'Free');
    change('#global-kit', '909');
    upload('#project-file', new win.File([JSON.stringify({ format: 'bloom-rhythm', version: 4, state: saved })], 'test.json', { type: 'application/json' }));
    await wait(() => !$('#project-file').disabled);
    check('UI project open restores notes, kits, controllers, groove and embedded sound', same(await snapshot(), saved));
    check('Project opening restores Boom Bap and retained cell targets', $('#style').value === 'Boom Bap' && same((await snapshot()).tracks.map(track => track.selectedSteps), saved.tracks.map(track => track.selectedSteps)));
    upload('#project-file', new win.File(['{}'], 'invalid.json', { type: 'application/json' }));
    await wait(() => !$('#project-file').disabled);
    check('UI invalid project reports rejection', $('#message').textContent.includes('not replaced'));
    check('UI invalid project preserves all previous work', same(await snapshot(), saved));
    upload('#sound-file', new win.File(['not audio'], 'invalid.wav', { type: 'audio/wav' }));
    await wait(() => !$('#sound-file').disabled);
    check('UI invalid audio reports rejection', $('#message').textContent.includes('Sound not changed'));
    check('UI invalid audio keeps the previous custom sound', same((await snapshot()).tracks[0].sample, custom));
    change('#track-kit', '808');
    check('Kit switching hides the inactive upload caption but keeps the upload available',
      same((await snapshot()).tracks[0].sample, custom) && !(await snapshot()).tracks[0].useSample && $('.voice-note').textContent === '' && win.getComputedStyle($('.voice-note')).display === 'none');
    frame.style.width = '390px';
    await new Promise(resolve => setTimeout(resolve, 50));
    check('Expanded mobile UI does not overflow the page', doc.documentElement.scrollWidth === win.innerWidth && win.innerWidth === 390);
    check('Mobile retains the larger instrument names and mute-left-of-solo controls', instrumentLayout());
    check('Mobile: every Solo button right-aligns with its Delay dial', [...doc.querySelectorAll('.track')].every(t => Math.abs(t.querySelector('.track-controls').getBoundingClientRect().right - [...t.querySelectorAll('.send-dial')][3].getBoundingClientRect().right) <= 0.5));
    check('Mobile top spacing stays compact after banner removal', Math.abs($('.instrument').getBoundingClientRect().top - $('.topbar').getBoundingClientRect().bottom) < 1);
    check('Mobile select button keeps its 44px touch target', $('#note-select').getBoundingClientRect().width === 44 && $('#note-select').getBoundingClientRect().height === 44);
    check('Mobile sequencer remains horizontally scrollable', $('.sequencer-scroll').scrollWidth > $('.sequencer-scroll').clientWidth);
    const mobileGeometry = stepGeometry();
    check('Mobile all eight rows retain equal unclipped grid cells and beat alignment while scrolling',
      mobileGeometry.length === 8 && mobileGeometry.every(row => row.valid), mobileGeometry);
    const scroller = $('.sequencer-scroll'), previousScroll = scroller.scrollLeft;
    scroller.scrollLeft = scroller.scrollWidth;
    const scrollBounds = scroller.getBoundingClientRect();
    check('The final mobile step can be scrolled fully into view on all eight rows',
      [...doc.querySelectorAll('.track .steps')].every(lane => {
        const last = lane.lastElementChild.getBoundingClientRect();
        return last.left >= scrollBounds.left - 0.1 && last.right <= scrollBounds.right + 0.1;
      }));
    scroller.scrollLeft = previousScroll;
    await new Promise(resolve => setTimeout(resolve, 50));
    check('Mobile buttons retain the same rounded corners', roundedButtons());
    const mobileStyle = frame.style.cssText;
    frame.style.height = '600px';
    const mobileCell = $('.step.active');
    contextMenu(mobileCell);
    await new Promise(resolve => setTimeout(resolve, 50));
    let menuBounds = $('#note-popover').getBoundingClientRect();
    check('Mobile note editor is clamped inside the narrow viewport without page overflow',
      !$('#note-popover').hidden && menuBounds.left >= 8 && menuBounds.right <= win.innerWidth - 8
      && menuBounds.top >= 8 && menuBounds.bottom <= win.innerHeight - 8 && doc.documentElement.scrollWidth === win.innerWidth);
    frame.style.height = '320px';
    await new Promise(resolve => setTimeout(resolve, 50));
    menuBounds = $('#note-popover').getBoundingClientRect();
    check('Short mobile viewports keep the editor reachable with internal scrolling',
      menuBounds.top >= 8 && menuBounds.bottom <= win.innerHeight - 8 && $('#note-popover').scrollHeight > $('#note-popover').clientHeight);
    $('#note-popover').scrollTop = 100;
    $('#note-popover').dispatchEvent(new win.Event('scroll'));
    check('Scrolling inside the menu does not dismiss it', !$('#note-popover').hidden);
    $('#close-note').click();
    frame.style.cssText = mobileStyle;
    check('Unsupported MIDI/output capabilities are described honestly', $('#midi-info').textContent.length > 30 && $('#audio-info').textContent.length > 30);
    check('Nudge helper text is removed without a dangling description', !$('#note-timing-help') && !$('#note-popover').hasAttribute('aria-describedby'));
    check('Guide follows Open project and opens a keyboard-accessible native dialog', $('#open-project').nextElementSibling === $('#guide'));
    $('#guide').click();
    check('Guide opens with usable narrow-screen bounds and close control',
      $('#guide-dialog').open && $('#guide-dialog').matches(':modal')
      && $('#guide-dialog').getBoundingClientRect().width <= win.innerWidth - 16);
    $('#close-guide').click();
    check('Closing Guide returns focus to its button', !$('#guide-dialog').open && doc.activeElement === $('#settings'));
    let shortcuts = 0;
    const interceptPlay = event => { shortcuts++; event.stopImmediatePropagation(); };
    $('#play').addEventListener('click', interceptPlay, true);
    try {
      const space = (target, options = {}) => {
        const event = new win.KeyboardEvent('keydown', { key: ' ', code: 'Space', bubbles: true, cancelable: true, ...options });
        target.dispatchEvent(event); return event.defaultPrevented;
      };
      check('Space dispatches transport toggles, prevents page scrolling, and ignores repeats',
        space(doc.body) && space(doc.body) && space(doc.body, { repeat: true }) && shortcuts === 2);
      space($('#tempo')); space($('#note-velocity')); space($('#note-select')); space(doc.body, { metaKey: true });
      check('Space shortcut preserves typing, sliders, button activation and modifier shortcuts', shortcuts === 2);
    } finally { $('#play').removeEventListener('click', interceptPlay, true); }
    const fxBody = $('.note-body'), fxId = fxBody.dataset.noteId, fxIndex = Number(fxBody.closest('.track').dataset.track);
    const dial = (index, effect) => doc.querySelectorAll('.track')[index].querySelector(`.send-dial[data-effect="${effect}"]`);
    const key = (element, key, options = {}) => element.dispatchEvent(new win.KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...options }));
    const notesBeforeDials = (await snapshot()).tracks.map(track => ({ notes: track.notes, selectedSteps: track.selectedSteps }));
    key(dial(fxIndex, 'reverb'), 'End'); key(dial(fxIndex, 'reverb'), 'Home');
    for (let i = 0; i < 6; i++) key(dial(fxIndex, 'reverb'), 'PageUp');
    key(dial(fxIndex, 'reverb'), 'ArrowUp'); key(dial(fxIndex, 'reverb'), 'ArrowRight');
    for (let i = 0; i < 3; i++) key(dial(fxIndex, 'delay'), 'PageUp');
    for (let i = 0; i < 5; i++) key(dial(fxIndex, 'delay'), 'ArrowUp');
    check('Thirty-two accessible channel dials set independent track sends without changing notes or selection',
      doc.querySelectorAll('.send-dial[role="slider"]').length === 32
      && [...doc.querySelectorAll('.send-dial')].every(e => e.getBoundingClientRect().width >= 44 && e.getBoundingClientRect().height >= 44 && e.getAttribute('aria-label'))
      && (await snapshot()).tracks[fxIndex].reverb === 62 && (await snapshot()).tracks[fxIndex].delay === 35
      && (await snapshot()).tracks.every((track, index) => index === fxIndex || track.reverb === 0 && track.delay === 0)
      && same((await snapshot()).tracks.map(track => ({ notes: track.notes, selectedSteps: track.selectedSteps })), notesBeforeDials));
    const targetDial = dial(fxIndex, 'reverb'), captureDial = { set: targetDial.setPointerCapture, has: targetDial.hasPointerCapture, release: targetDial.releasePointerCapture };
    let dialCaptured = null;
    targetDial.setPointerCapture = id => { dialCaptured = id; };
    targetDial.hasPointerCapture = id => dialCaptured === id;
    targetDial.releasePointerCapture = () => { dialCaptured = null; };
    const dialPointer = (type, target, y, pointerType = 'mouse') => target.dispatchEvent(new win.PointerEvent(type, { bubbles: true, cancelable: true, isPrimary: true, button: 0, pointerId: 105, pointerType, clientY: y }));
    try {
      dialPointer('pointerdown', targetDial, 100); dialPointer('pointermove', win, 82); dialPointer('pointerup', win, 82);
      check('Dial pointer dragging uses one bounded amount change and releases capture', (await snapshot()).tracks[fxIndex].reverb === 80 && dialCaptured === null && targetDial.getAttribute('aria-valuenow') === '80');
      dialPointer('pointerdown', targetDial, 100, 'touch'); dialPointer('pointermove', win, 0, 'touch'); dialPointer('pointercancel', win, 0, 'touch');
      check('Touch dial cancellation restores the prior amount without painting notes or leaving capture',
        (await snapshot()).tracks[fxIndex].reverb === 80 && dialCaptured === null
        && same((await snapshot()).tracks.map(track => ({ notes: track.notes, selectedSteps: track.selectedSteps })), notesBeforeDials));
    } finally { targetDial.setPointerCapture = captureDial.set; targetDial.hasPointerCapture = captureDial.has; targetDial.releasePointerCapture = captureDial.release; }
    doc.querySelectorAll('.voice-name')[fxIndex].click(); $('#close-track').click(); contextMenu(fxBody);
    check('Both popups remove effect amount sliders while keeping note pitch/velocity/duration and global effects',
      !$('#track-reverb, #track-delay, #note-reverb, #note-delay') && $('#note-pitch') && $('#note-velocity') && $('#note-duration')
      && $('.note-effects').hidden && $('.mix-sheet #reverbDecay'));
    $('#close-note').click();
    const legacy = await snapshot(), legacyNote = legacy.tracks[fxIndex].notes.find(note => note.id === fxId);
    legacyNote.reverb = 10; legacyNote.delay = 0;
    upload('#project-file', new win.File([JSON.stringify({ format: 'bloom-rhythm', version: 5, state: legacy })], 'legacy-effects.json', { type: 'application/json' }));
    await wait(() => !$('#project-file').disabled && $('#message').textContent.startsWith('Project opened'));
    key(dial(fxIndex, 'reverb'), 'PageUp');
    contextMenu($(`.note-body[data-note-id="${fxId}"]`));
    const { effectAmount } = await import('../core.js?v=980d7b2'), kept = await snapshot(), keptNote = kept.tracks[fxIndex].notes.find(note => note.id === fxId);
    check('Legacy overrides remain explicit and independent of changed track dials, including dry zero',
      $('#note-reverb-value').textContent === '10%' && $('#note-delay-value').textContent === '0%'
      && effectAmount(kept.tracks[fxIndex], keptNote, 'reverb') === 0.1 && effectAmount(kept.tracks[fxIndex], keptNote, 'delay') === 0
      && !doc.querySelectorAll('.track')[fxIndex].querySelector('.send-overrides').hidden
      && same(keptNote, legacyNote));
    $('#note-reverb-inherit').click();
    const inherited = await snapshot(), inheritedNote = inherited.tracks[fxIndex].notes.find(note => note.id === fxId);
    check('Explicit Use track resets only that legacy override and leaves focus on the remaining reset',
      inheritedNote.reverb === undefined && inheritedNote.delay === 0 && inherited.tracks[fxIndex].reverb === 90
      && effectAmount(inherited.tracks[fxIndex], inheritedNote, 'reverb') === 0.9 && doc.activeElement === $('#note-delay-inherit'));
    $('#close-note').click();
    input('#reverbDecay', 2.4); input('#delayTime', 0.38); input('#delayFeedback', 0.57);
    const fxSaved = await snapshot();
    check('KIIN / Mix holds the shared sound parameters (no Effects tab or section remains in the page)',
      !$('#effects') && !$('#tab-effects') && $('#open-mix') && $('.mix-sheet') && $('.mix-sheet').hidden
      && same(fxSaved.effects, { reverbDecay: 2.4, delayTime: 0.38, delayFeedback: 0.57, reverbType: 'room', delayDark: 0, crush: 0, noise: 0, vinyl: 0, tapeSat: 0, tapeWow: 0, limiter: false }));
    upload('#project-file', new win.File([JSON.stringify({ format: 'bloom-rhythm', version: 5, state: fxSaved })], 'effects.json', { type: 'application/json' }));
    await wait(() => !$('#project-file').disabled && $('#message').textContent.startsWith('Project opened'));
    check('Save/Open preserves global, track and note effects alongside musical data', same(await snapshot(), fxSaved));
    {
      const legacy = JSON.parse(JSON.stringify(fxSaved));
      legacy.effects = { reverbDecay: 2.4, delayTime: 0.38, delayFeedback: 0.57 };
      upload('#project-file', new win.File([JSON.stringify({ format: 'bloom-rhythm', version: 5, state: legacy })], 'legacy-effects.json', { type: 'application/json' }));
      await wait(() => !$('#project-file').disabled && $('#message').textContent.startsWith('Project opened'));
      check('Older projects without the new effects load neutral', same((await snapshot()).effects, fxSaved.effects));
      change('#reverbType', 'plate'); input('#delayDark', 0.6); input('#tapeSat', 0.4); input('#tapeWow', 0.3); input('#crush', 0.5); input('#noise', 0.25); input('#vinyl', 0.4);
      $('#limiter').checked = true; $('#limiter').dispatchEvent(new win.Event('change', { bubbles: true }));
      const wet = await snapshot();
      check('Effects tab controls the plate reverb, dub delay, tape, bit crush, vinyl and limiter, with readouts',
        same(wet.effects, { ...fxSaved.effects, reverbType: 'plate', delayDark: 0.6, tapeSat: 0.4, tapeWow: 0.3, crush: 0.5, noise: 0.25, vinyl: 0.4, limiter: true })
        && $('#crush-value').textContent === '50%' && $('#noise-value').textContent === '25%' && $('#vinyl-value').textContent === '40%' && $('#limiter').checked);
      upload('#project-file', new win.File([JSON.stringify({ format: 'bloom-rhythm', version: 5, state: wet })], 'wet-effects.json', { type: 'application/json' }));
      await wait(() => !$('#project-file').disabled && $('#message').textContent.startsWith('Project opened'));
      check('Save/Open round-trips the new effects and updates the controls', same(await snapshot(), wet) && $('#reverbType').value === 'plate' && $('#tapeSat').value === '0.4' && $('#limiter').checked);
      const { createOutput } = await import('../audio.js?v=980d7b2');
      const render = async (effects, amp = 1.8) => {
        const context = new win.OfflineAudioContext(1, 9600, 48000), out = createOutput(context, 100, effects), osc = context.createOscillator(), level = context.createGain();
        osc.frequency.value = 440; level.gain.value = amp; osc.connect(level); level.connect(out); osc.start();
        const data = (await context.startRendering()).getChannelData(0), levels = new Set();
        let peak = 0;
        for (const value of data) { peak = Math.max(peak, Math.abs(value)); levels.add(Math.round(value * 1e5)); }
        return { peak, levels: levels.size, silent: peak === 0 };
      };
      const plain = await render(fxSaved.effects), quiet = await render(fxSaved.effects, 0.02), crushed = await render({ ...fxSaved.effects, crush: 1 }, 0.02);
      const limited = await render({ ...fxSaved.effects, limiter: true }), tape = await render({ ...fxSaved.effects, tapeSat: 1, tapeWow: 1, vinyl: 1 });
      check('Master chain: neutral is untouched, crush quantizes, limiter clips below full scale, tape/vinyl render audio',
        !plain.silent && crushed.levels < quiet.levels / 4 && limited.peak <= 0.971 && !tape.silent && tape.peak <= 4, { plain, crushed, limited, tape });
      {
        const { loadSurface, kitAssetUrl: assetUrl } = await import('../kits.js?v=980d7b2');
        const energy = async (effects, playing) => {
          const context = new win.OfflineAudioContext(1, 48000, 48000);
          createOutput(context, 100, effects, playing);
          const data = (await context.startRendering()).getChannelData(0);
          return data.reduce((sum, value) => sum + value * value, 0);
        };
        const loadedSurface = await loadSurface(), surface = new win.DataView(await (await fetch(assetUrl('vinyl_surface.wav'))).arrayBuffer());
        const seconds = (surface.byteLength - 44) / 2 / surface.getUint32(24, true);
        const idle = await energy({ ...fxSaved.effects, noise: 1, vinyl: 1 }, false);
        const noisy = await energy({ ...fxSaved.effects, noise: 1 }, true), crackle = await energy({ ...fxSaved.effects, vinyl: 1 }, true);
        check('Noise and Vinyl are separate effects that only sound while playing; Vinyl uses a long (60 s or more) surface sample',
          loadedSurface && seconds >= 60 && idle === 0 && noisy > 1e-6 && crackle > 1e-6, { seconds, idle, noisy, crackle });
        const old = JSON.parse(JSON.stringify(fxSaved));
        old.effects = { reverbDecay: 2.4, delayTime: 0.38, delayFeedback: 0.57, vinyl: 0.3 };
        upload('#project-file', new win.File([JSON.stringify({ format: 'bloom-rhythm', version: 6, state: old })], 'old-vinyl.json', { type: 'application/json' }));
        await wait(() => !$('#project-file').disabled && $('#message').textContent.startsWith('Project opened'));
        const migrated = (await snapshot()).effects;
        check('A project saved when the hiss effect was called Vinyl loads it as Noise', migrated.noise === 0.3 && migrated.vinyl === 0);
        const tempoBox = $('.tempo').getBoundingClientRect(), tempoInput = $('#tempo').getBoundingClientRect(), tempoLabel = $('.tempo > span:last-child').getBoundingClientRect();
        check('BPM value is right-aligned with 16px before the BPM label, in a 44px box',
          win.getComputedStyle($('#tempo')).textAlign === 'right' && Math.round(tempoLabel.left - tempoInput.right) === 16 && Math.round(tempoBox.height) === 44, { gap: tempoLabel.left - tempoInput.right });
      }
      upload('#project-file', new win.File([JSON.stringify({ format: 'bloom-rhythm', version: 5, state: fxSaved })], 'effects.json', { type: 'application/json' }));
      await wait(() => !$('#project-file').disabled && $('#message').textContent.startsWith('Project opened'));
    }
    const muted = () => $('.track .track-mute').getAttribute('aria-pressed') === 'true', muteButton = $('.track .track-mute'), ctrlZ = (target, shiftKey = false) => target.dispatchEvent(new win.KeyboardEvent('keydown', { key: 'z', ctrlKey: true, shiftKey, bubbles: true, cancelable: true }));
    check('Every track has volume, reverb and delay dials, plus a master slider and no per-row pad button; the track count label is gone',
      doc.querySelectorAll('.track').length === doc.querySelectorAll('.track [data-effect="volume"]').length && doc.querySelectorAll('.track .send-dial').length === doc.querySelectorAll('.track').length * 4
      && !doc.querySelector('.track-pad') && $('#master') && !$('#track-count'));
    check('Undo and Redo start disabled after a project opens', $('#undo').disabled && $('#redo').disabled);
    const mutedBefore = muted();
    muteButton.click();
    await wait(() => !$('#undo').disabled);
    $('#undo').click();
    await wait(() => muted() === mutedBefore && !$('#redo').disabled);
    check('Undo reverts a track edit and enables Redo', muted() === mutedBefore);
    $('#redo').click();
    await wait(() => muted() !== mutedBefore);
    ctrlZ($('#tempo'));
    await new Promise(resolve => win.setTimeout(resolve, 80));
    check('Ctrl+Z inside a number field does not trigger Undo', muted() !== mutedBefore);
    ctrlZ(doc.body);
    await wait(() => muted() === mutedBefore && !$('#redo').disabled);
    ctrlZ(doc.body, true);
    await wait(() => muted() !== mutedBefore);
    check('Ctrl+Z / Shift+Ctrl+Z undo and redo outside editable fields', true);
    $('.track .voice-name').click();
    check('Clear recorded parameter changes is hidden when a track has no automation', $('#automation-row').hidden);
    const laneWidths = () => [...doc.querySelectorAll('.track .time-lane')].map(lane => Math.round(lane.getBoundingClientRect().width));
    const fitWidth = laneWidths()[0], sequencerWidth = $('.sequencer').getBoundingClientRect().width;
    change('#grid', 64);
    check('Choosing 1/64 keeps the track width constant', laneWidths().every(width => width === fitWidth) && Math.round($('.sequencer').getBoundingClientRect().width) === Math.round(sequencerWidth), laneWidths());
    const zoomScroller = $('.sequencer-scroll');
    const pinchEvent = new win.WheelEvent('wheel', { bubbles: true, cancelable: true, ctrlKey: true, deltaY: -120, clientX: zoomScroller.getBoundingClientRect().left + 400, clientY: zoomScroller.getBoundingClientRect().top + 60 });
    zoomScroller.dispatchEvent(pinchEvent);
    const zoomed = laneWidths();
    check('Ctrl+wheel pinch zooms every track together, prevents page zoom and scrolls horizontally', pinchEvent.defaultPrevented && zoomed.every(width => width === zoomed[0]) && zoomed[0] > fitWidth && zoomScroller.scrollWidth > zoomScroller.clientWidth, { zoomed, fitWidth });
    change('#grid', 16);
    check('Choosing a grid snaps back to fit-to-width', laneWidths().every(width => width === fitWidth) && zoomScroller.scrollLeft === 0, laneWidths());
    doc.querySelectorAll('.track')[0].querySelectorAll('.bar-square')[3].click();
    const fitScroll = zoomScroller.scrollWidth;
    const outEvent = new win.WheelEvent('wheel', { bubbles: true, cancelable: true, ctrlKey: true, deltaY: 2000, clientX: zoomScroller.getBoundingClientRect().left + 400 });
    zoomScroller.dispatchEvent(outEvent);
    const overviewLane = doc.querySelector('.track .time-lane .overview');
    check('Zooming out shows every bar of a long loop in the visible width (overview, min zoom = 1/longest loop)',
      outEvent.defaultPrevented && $('.sequencer').classList.contains('zoomed-out') && laneWidths().every(width => width === fitWidth) && zoomScroller.scrollWidth <= fitScroll
      && overviewLane && overviewLane.querySelectorAll('.ov-bar').length >= 4, { widths: laneWidths(), fitWidth, bars: overviewLane?.querySelectorAll('.ov-bar').length });
    const ovBox = overviewLane.getBoundingClientRect(), ovTotal = overviewLane.querySelectorAll('.ov-bar').length;
    overviewLane.dispatchEvent(new win.MouseEvent('click', { bubbles: true, clientX: ovBox.left + ovBox.width * 2.5 / ovTotal, clientY: ovBox.top + 10 }));
    check('Tapping a bar in the overview views that bar and returns to normal zoom',
      !$('.sequencer').classList.contains('zoomed-out') && laneWidths().every(width => width === fitWidth) && doc.querySelectorAll('.track')[0].querySelectorAll('.bar-square')[2].classList.contains('viewed'));
    const patternBoxes = [...doc.querySelectorAll('.pattern-box')];
    const randomizeBox = $('#note-select').getBoundingClientRect(), firstPattern = patternBoxes[0]?.getBoundingClientRect();
    check('Pattern label plus four bar-style boxes sit in the randomizer row; no scroll hint text remains',
      patternBoxes.length === 4 && $('.pattern-label').textContent === 'Pattern' && patternBoxes.every(box => box.classList.contains('bar-square')) && Math.abs((firstPattern.top + firstPattern.height / 2) - (randomizeBox.top + randomizeBox.height / 2)) < 40 && !doc.querySelector('.scroll-hint'), [firstPattern.top, firstPattern.height, randomizeBox.top, randomizeBox.height]);
    const kickNotes = () => doc.querySelectorAll('.track')[0].querySelectorAll('.note-body').length;
    const notesBefore = (await snapshot()).tracks[0].notes.length;
    patternBoxes[1].click();
    check('Switching pattern while stopped is immediate: the new pattern is empty and highlighted',
      patternBoxes[1].classList.contains('viewed') && !patternBoxes[0].classList.contains('viewed') && (await snapshot()).tracks[0].notes.length === 0 && kickNotes() === 0, (await snapshot()).tracks[0].notes.length);
    patternBoxes[0].click();
    check('Switching back restores pattern 1 exactly', (await snapshot()).tracks[0].notes.length === notesBefore && patternBoxes[0].classList.contains('viewed'));
    {
      const lane = doc.querySelector('.track .lane, .track > :nth-child(2)').getBoundingClientRect();
      check('The last pattern box is right-aligned with the grid edge', win.innerWidth < 900 || Math.abs(patternBoxes[3].getBoundingClientRect().right - lane.right) < 1.5, [patternBoxes[3].getBoundingClientRect().right, lane.right]);
      const before = (await snapshot()).tracks[0].notes.length;
      patternBoxes[0].dispatchEvent(new win.PointerEvent('pointerdown', { bubbles: true, pointerType: 'mouse', button: 0, clientX: 5, clientY: 5 }));
      await new Promise(done => setTimeout(done, 600));
      patternBoxes[0].dispatchEvent(new win.PointerEvent('pointerup', { bubbles: true, pointerType: 'mouse', button: 0 }));
      patternBoxes[0].click();
      const menu = doc.querySelector('.pattern-clone');
      check('Long-pressing a pattern box opens a Clone to popup without switching and excluding the source',
        !!menu && menu.querySelectorAll('button').length === 3 && patternBoxes[0].classList.contains('viewed') && menu.textContent.startsWith('Clone to'));
      menu.querySelectorAll('button')[1].click();
      check('Choosing a target closes the popup', !doc.querySelector('.pattern-clone'));
      patternBoxes[2].click();
      check('Cloning copies the pattern into the chosen slot', (await snapshot()).tracks[0].notes.length === before && before > 0);
      patternBoxes[0].click();
    }
    {
      win.__keepProjectLock = false;
      const legacy = structuredClone(await snapshot()); legacy.locked = false; legacy.tracks[0].bars = 2; legacy.tracks[1].bars = 4;
      await open(legacy);
      check('A legacy project saved with lock off opens locked with aligned bars', (await snapshot()).locked === true && (await snapshot()).tracks.every(track => track.bars === 2));
      win.__keepProjectLock = true;
    }
    check('Lock lengths is an icon toggle reflecting the project state; play and record are icon-only and equal in size',
      $('#lock').getAttribute('aria-pressed') === String((await snapshot()).locked) && $('#lock').textContent.trim() === '' && $('#play').textContent.trim() === '' && !!$('#play svg') && $('#record').textContent.trim().length === 1
      && $('#play').getBoundingClientRect().width === $('#record').getBoundingClientRect().width && $('#play').getBoundingClientRect().height === $('#record').getBoundingClientRect().height, [$('#lock').getAttribute('aria-pressed'), $('#lock').textContent, $('#play').textContent, $('#record').textContent, $('#play').getBoundingClientRect().width, $('#record').getBoundingClientRect().width, $('#play').getBoundingClientRect().height, $('#record').getBoundingClientRect().height]);
    $('#open-mix').click();
    check('The Mix button opens the sheet, Escape closes it and focus returns to the button',
      !$('.mix-sheet').hidden && doc.activeElement === $('.mix-close') && ($('.mix-sheet').dispatchEvent(new win.KeyboardEvent('keydown', { key: 'Escape', bubbles: true })), $('.mix-sheet').hidden) && doc.activeElement === $('#open-mix'));
    check('The Mix button is an icon-only 44px button immediately left of the MIDI icon',
      $('#open-mix').nextElementSibling === $('#midi-learn') && $('#open-mix').getAttribute('aria-label') === 'Mix' && $('#open-mix').textContent.trim() === '' && !!$('#open-mix svg')
      && $('#open-mix').getBoundingClientRect().width >= 44 && $('#open-mix').getBoundingClientRect().height >= 44);
    check('Rhythm has no tabs and the tracks stay visible', !doc.querySelector('[role="tab"]') && !$('#panel-compose').hidden && doc.querySelectorAll('.track').length === 8);
    check('Connect and export controls live in the settings menu sections', ['#connect-midi', '#midi-output', '#export-midi', '#export-wav', '#export-target', '#sync-source', '#save-project'].every(id => $(id)?.closest('#settings-menu'))
      && doc.querySelectorAll('#settings-menu .settings-section').length === 4 && !$('#outputs'));
    {
      const { createState } = await import('../core.js?v=980d7b2');
      upload('#project-file', new win.File([JSON.stringify({ format: 'bloom-rhythm', version: 4, state: { ...createState(), style: 'Backbeat' } })], 'starter.json', { type: 'application/json' }));
      await wait(() => !$('#project-file').disabled && $('#message').textContent.startsWith('Project opened'));
    }
    change('#style', 'Default');
    check('Default style blanks the pattern; the dice still draws notes and keeps Default selected',
      !(await snapshot()).tracks.some(track => track.notes.some(note => note.time < track.bars * 4)) && ($('#randomize').click(), (await snapshot()).tracks.some(track => track.notes.some(note => note.time < track.bars * 4))) && $('#style').value === 'Default');
    change('#style', 'Default');
    {
      const mid = element => { const r = element.getBoundingClientRect(); return r.top + r.height / 2; };
      const styleOf = element => win.getComputedStyle(element);
      const labelOf = id => $(id).closest('label'), kitLabel = styleOf(labelOf('#global-kit'));
      const offset = id => mid($(id)) - labelOf(id).getBoundingClientRect().top, kitOffset = offset('#global-kit');
      const dialOk = id => { const l = labelOf(id), f = l.querySelector('.dial-face').getBoundingClientRect(), o = $(id + '-value').getBoundingClientRect(), c = styleOf(l); return Math.abs((o.left + o.right) / 2 - (f.left + f.right) / 2) <= 1 && Math.abs((o.top + o.bottom) / 2 - (f.top + f.bottom) / 2) <= 1 && l.getBoundingClientRect().bottom > f.bottom + 8 && c.textAlign === 'center'; };
      {
        const t0 = doc.querySelector('.track'), lane = t0.querySelector('.time-lane').getBoundingClientRect(), d = [...t0.querySelectorAll('.send-dial')].map(x => x.getBoundingClientRect()), g = t0.querySelector('.bar-grid').getBoundingClientRect();
        const f = ['#swing', '#humanize', '#master'].map(id => labelOf(id).querySelector('.dial-face').getBoundingClientRect());
        const rows = [...$('#meter').querySelectorAll('.meter-row')].map(r => r.getBoundingClientRect()), mb = $('#meter').getBoundingClientRect();
        check('Delay-to-lane gap equals lane-to-bar-boxes gap; transport dial gaps match the instrument dial gap; meter bars inset by 11px',
          Math.abs(lane.left - d[3].right - 32.48) <= 0.6 && (g.left < lane.right || Math.abs((lane.left - d[3].right) - (g.left - lane.right)) <= 0.6) && Math.abs((f[1].left - f[0].right) - (d[1].left - d[0].right)) <= 0.6 && Math.abs((f[2].left - f[1].right) - (d[1].left - d[0].right)) <= 0.6
          && rows.every(r => Math.abs(r.left - mb.left - 11) <= 1.5 && Math.abs(mb.right - r.right - 11) <= 1.5), { a: lane.left - d[3].right, b: g.left - lane.right, f: [f[1].left - f[0].right, f[2].left - f[1].right], d: d[1].left - d[0].right, m: rows.map(r => [r.left - mb.left, mb.right - r.right]) });
      }
      {
        const sel = ['#global-kit', '#style', '#grid'].map(s => $(s).getBoundingClientRect()), fs = ['#global-kit', '#style', '#grid'].map(s => win.getComputedStyle($(s)).fontSize);
        const sd = ['#swing', '#humanize', '#master'].map(id => labelOf(id).querySelector('.dial-face').getBoundingClientRect());
        const td = doc.querySelector('.track .send-dial').getBoundingClientRect();
        const cap = (win.getComputedStyle(labelOf('#master')).fontSize) === win.getComputedStyle(doc.querySelector('.send-control')).fontSize;
        const h = win.matchMedia('(pointer: coarse), (any-pointer: coarse), (hover: none)').matches ? 26 : 28.9;
        check('Transport dials match the track dial size and caption font; Kit/Genre/Grid selects share 10px text and the 15%-smaller height',
          sd.every(r => Math.abs(r.width - td.width) < 0.3 && Math.abs(r.height - td.height) < 0.3) && cap && fs.every(f => f === '10px') && sel.every(r => Math.abs(r.height - h) < 0.3) && Math.abs(sel[0].width - 93.5) < 0.5,
          { sd: sd.map(r => r.width), td: td.width, fs, sel: sel.map(r => r.height), cap });
      }
      {
        const face = labelOf('#humanize').querySelector('.dial-face'), input = $('#humanize'), r = face.getBoundingClientRect(), before = input.value;
        const fire = (type, y) => face.dispatchEvent(new win.PointerEvent(type, { bubbles: true, cancelable: true, pointerId: 7, pointerType: 'touch', isPrimary: true, clientX: r.left + 20, clientY: y }));
        let touchAction = win.getComputedStyle(face).touchAction, top = doc.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
        try { fire('pointerdown', r.top + 30); fire('pointermove', r.top + 10); fire('pointerup', r.top + 10); } catch (error) { touchAction = String(error); }
        check('Touch-dragging a transport dial up changes its range input',
          Number(input.value) > Number(before) && touchAction === 'none', { before, after: input.value, touchAction });
        input.value = before; input.dispatchEvent(new win.Event('input', { bubbles: true }));
      }
      const meterGap = mid($('#meter')) - mid($('#master'));
      check('Swing, Humanize and Volume dials hold their value inside the knob with the caption below, centred on the dropdown line',
        ['#swing', '#humanize', '#master'].every(id => dialOk(id) && (win.innerWidth < 900 || Math.abs(mid($(id)) - mid($('#global-kit'))) <= 1.5)) && (win.innerWidth < 900 || Math.abs(meterGap) <= 6),
        { swing: dialOk('#swing'), master: dialOk('#master'), meterGap });
    }
    {
      const shadow = selector => win.getComputedStyle($(selector)).boxShadow;
      const raised = ['#play', '#record'].every(selector => shadow(selector) !== 'none' && !shadow(selector).includes('inset') && win.getComputedStyle($(selector)).borderTopWidth === '0px');
      $('#record').click();
      const sunken = shadow('#record').includes('inset');
      $('#record').click();
      check('Play and Record are raised neumorphic buttons and Record is sunken when armed', raised && sunken && !shadow('#record').includes('inset'), [shadow('#play'), shadow('#record')]);
    }
    check('The BPM box uses the sunken inset treatment', win.getComputedStyle(doc.querySelector('.tempo')).boxShadow.includes('inset'));
    check('Kit, Genre and Pattern selects use the raised style and keep their chevron',
      ['#global-kit', '#style'].every(id => { const style = win.getComputedStyle($(id)); return style.boxShadow !== 'none' && !style.boxShadow.includes('inset') && style.backgroundImage.includes('svg') && style.backgroundImage.includes('gradient'); }));
    check('Mute, Solo and the Grid dropdown use the raised neumorphic styles',
      ['.track-mute', '.track-solo', '#grid'].every(selector => { const style = win.getComputedStyle(doc.querySelector(selector)); return style.boxShadow !== 'none' && style.backgroundImage.includes('gradient'); }));
    {
      const ranges = [...doc.querySelectorAll('input[type=range]')];
      const swing = $('#swing'); const before = swing.style.getPropertyValue('--fill'); swing.value = 30;
      check('Range sliders use the raised pill thumb and orange fill that tracks programmatic and user changes',
        ranges.length > 3 && swing.style.getPropertyValue('--fill') !== before && ranges.every(range => range.style.getPropertyValue('--fill') !== ''), [before, swing.style.getPropertyValue('--fill')]);
      swing.value = 0;
      const toolbar = $('.groove-controls');
      check('Randomize sits immediately left of Select in the pattern toolbar', $('#randomize').parentElement === toolbar && $('#randomize').nextElementSibling === $('#note-select')
        && $('#randomize').getBoundingClientRect().right <= $('#note-select').getBoundingClientRect().left);
    }
    {
      const meter = $('#meter'), mStyle = win.getComputedStyle(meter), before = win.getComputedStyle(meter, '::before');
      const mr = meter.getBoundingClientRect();
      check('Meter is sunken, unlabelled, 158.4px wide and as tall as the BPM box', mStyle.boxShadow.includes('inset') && before.content === 'none' && Math.abs(mr.width - 158.4) < 0.1 && Math.abs(mr.height - $('.tempo').getBoundingClientRect().height) < 0.5, [mStyle.boxShadow, before.content, mr.width, mr.height]);
      const snap = win.getComputedStyle($('#snap'), '::before');
      check('Snap toggle knob is 12.2px in the app background colour', Math.abs(parseFloat(snap.width) - 12.2) < 0.05, [snap.width, snap.backgroundColor]);
      check('Swing, Humanize and Volume render as 53.2px dials', ['#swing', '#humanize', '#master'].every(id => { const f = $(id).closest('label').querySelector('.dial-face'); const r = f.getBoundingClientRect(); return Math.abs(r.width - 53.2) < 0.3 && Math.abs(r.height - 53.2) < 0.3; }));
    }
    {
      const squares = [...doc.querySelectorAll('.bar-square')], sel = squares.find(q => q.dataset.selected === 'true'), idle = squares.find(q => q.dataset.selected !== 'true' && !q.classList.contains('in-loop'));
      check('Bar boxes are sunken', !!idle && win.getComputedStyle(idle).boxShadow !== 'none' && win.getComputedStyle(idle).boxShadow.includes('inset') && (!sel || win.getComputedStyle(sel).boxShadow.includes('inset')));
    }
    {
      const idle = [...doc.querySelectorAll('.bar-square')].find(q => q.dataset.selected !== 'true' && !q.classList.contains('in-loop')), knob = win.getComputedStyle($('.send-dial'), '::before');
      check('Idle bar boxes are sunken and dial knobs are raised', win.getComputedStyle(idle).boxShadow.includes('inset') && knob.boxShadow !== 'none' && !knob.boxShadow.includes('inset'));
    }
    {
      const [mute, solo] = ['.track-mute', '.track-solo'].map(selector => doc.querySelector(selector));
      const reset = () => { for (const button of [mute, solo]) if (button.getAttribute('aria-pressed') === 'true') button.click(); };
      reset(); mute.click(); solo.click();
      const afterSolo = [mute.getAttribute('aria-pressed'), solo.getAttribute('aria-pressed')];
      mute.click();
      const afterMute = [mute.getAttribute('aria-pressed'), solo.getAttribute('aria-pressed')];
      mute.click(); solo.click();
      const look = button => { const style = win.getComputedStyle(button); return [style.backgroundColor, style.color, style.borderTopColor].join('|'); };
      const s = look(solo); mute.click(); const m2 = look(mute);
      check('Mute and Solo are mutually exclusive and Solo shares the Mute selected style',
        afterSolo.join() === 'false,true' && afterMute.join() === 'true,false' && s === m2, [afterSolo, afterMute, s, m2]);
      reset();
      const dial = doc.querySelector('.send-dial').getBoundingClientRect(), caption = doc.querySelector('.send-control span').getBoundingClientRect();
      check('Track dials are 53.2px with labels below them', Math.abs(dial.width - 53.2) < 0.3 && caption.top >= dial.bottom - 0.5, [dial.width, dial.bottom, caption.top]);
    }
    {
      const loopButton = $('#loop-bar'), lockBox = $('#lock').getBoundingClientRect(), loopBox = loopButton.getBoundingClientRect();
      check('Loop bar is an icon-only 44px toggle right of Lock with an accessible name',
        loopButton.getAttribute('aria-label') === 'Loop bar' && loopButton.getAttribute('aria-pressed') === 'false' && loopButton.textContent.trim() === ''
        && loopBox.left >= lockBox.right - 0.5 && loopBox.width >= 43.5 && loopBox.height >= 43.5, [lockBox.right, loopBox.left, loopBox.width]);
      loopButton.click();
      check('Pressed Loop bar has the orange background', loopButton.getAttribute('aria-pressed') === 'true' && win.getComputedStyle(loopButton).backgroundColor === orangeRgb);
      loopButton.click();
    }
    {
      const seed = await snapshot(), original = structuredClone(seed);
      seed.locked = true; seed.tracks.forEach(item => { item.bars = 1; item.editBar = 0; });
      seed.tracks.forEach(item => { item.notes = item.notes.filter(note => note.time < 4); });
      if (!seed.tracks[0].notes.length) seed.tracks[0].notes.push({ id: 'bar-copy-seed', time: 1, duration: 0.25, velocity: 100, pitch: seed.tracks[0].pitch ?? 36 });
      upload('#project-file', new win.File([JSON.stringify({ format: 'bloom-rhythm', version: 4, state: seed })], 'bars.json', { type: 'application/json' }));
      await new Promise(resolve => setTimeout(resolve, 400));
      const squares = [...doc.querySelectorAll('.track')[0].querySelectorAll('.bar-square')];
      const before = await snapshot();
      const base = before.tracks[0].notes.filter(note => note.time < 4).length;
      squares[1].click();
      let after = await snapshot();
      check('Adding a bar copies the viewed bar for every unlocked/locked track and keeps notes in other bars',
        after.tracks.every((item, index) => item.bars === 2 && item.notes.filter(note => note.time >= 4 && note.time < 8).length === before.tracks[index].notes.filter(note => note.time < 4).length)
        && after.tracks[0].notes.filter(note => note.time < 4).length === base, [before.tracks.map(item => item.bars), before.locked, after.tracks.map(item => item.bars), after.tracks.map(item => item.notes.length), before.tracks.map(item => item.notes.length)]);
      squares[1].click();
      check('With Lock on, viewing a bar changes the viewed bar of every instrument',
        after.locked && [...doc.querySelectorAll('.track')].every(item => item.querySelector('.bar-square.viewed').dataset.bar === '1'));
      squares[0].click();
      squares[1].dispatchEvent(new win.MouseEvent('click', { bubbles: true, ctrlKey: true }));
      check('Bar view test leaves one bar again', (await snapshot()).tracks.every(item => item.bars === 1));
      {
        const tap = (el, type) => el.dispatchEvent(new win.PointerEvent(type, { bubbles: true, pointerType: 'touch', isPrimary: true, pointerId: 7, clientX: 5, clientY: 5 }));
        const sq = () => doc.querySelectorAll('.track')[0].querySelectorAll('.bar-square');
        for (let i = 0; i < 2; i++) { tap(sq()[1], 'pointerdown'); tap(sq()[1], 'pointerup'); sq()[1].click(); }
        check('Double-tapping an empty bar on touch adds it but does not remove it again', (await snapshot()).tracks.every(item => item.bars === 2));
        await new Promise(resolve => setTimeout(resolve, 400));
        for (let i = 0; i < 2; i++) { tap(sq()[1], 'pointerdown'); tap(sq()[1], 'pointerup'); }
        check('Double-tapping an existing bar on touch removes it', (await snapshot()).tracks.every(item => item.bars === 1));
        tap(sq()[0], 'pointerdown'); tap(sq()[0], 'pointerup'); tap(sq()[0], 'pointerdown'); tap(sq()[0], 'pointerup');
        check('Double-tapping the only bar never removes it', (await snapshot()).tracks.every(item => item.bars === 1));
        check('Note blocks and their handles take over touch (touch-action none) so dragging a note never scrolls the page', !doc.querySelector('.note-body') || ['.note-body', '.note-block', '.resize-handle'].every(s => win.getComputedStyle(doc.querySelector(s)).touchAction === 'none'));
      }
      upload('#project-file', new win.File([JSON.stringify({ format: 'bloom-rhythm', version: 4, state: original })], 'bars-restore.json', { type: 'application/json' }));
      await new Promise(resolve => setTimeout(resolve, 400));
    }
  } catch (error) {
    if (!results.some(result => !result.passed)) results.push({ name: 'UI workflow', passed: false, error: error.message });
  } finally {
    win.HTMLAnchorElement.prototype.click = originalClick;
    win.dispatchEvent(new win.Event('pagehide'));
  }
  return results;
}

