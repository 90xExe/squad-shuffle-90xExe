'use strict';
(() => {
  const {parseNames, groupLabel, createDrawForGroups, toCSV} = SquadDraw;
  const $ = id => document.getElementById(id);
  const colors = ['#492912','#382417','#4b2517','#3d2b18','#472219','#35291d','#4c301c','#3c2314','#432a20'];
  const storageKey = 'squad-shuffle-v1';
  let names = [], groups = [], picks = [], drawn = 0, state = 'ready', timer = null, toastTimer;
  let currentRun = 0;
  let groupSpecs = [], draftGroups = [];
  const selectedGroups = new Set();
  const groupName = index => groupSpecs[index]?.name || groupLabel(index);
  const standardGroups = (count, capacity) => Array.from({length: count}, (_, i) => ({name: groupLabel(i), capacity}));
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  function message(text, error = false) {
    clearTimeout(toastTimer);
    $('message').textContent = text;
    $('message').classList.toggle('error', error);
    $('message').hidden = false;
    toastTimer = setTimeout(() => { $('message').hidden = true; }, error ? 7000 : 3500);
  }
  function save() {
    try { localStorage.setItem(storageKey, JSON.stringify({names: $('names').value, count: $('group-count').value, capacity: $('capacity').value, speed: $('speed').value, groups: groupSpecs})); }
    catch { /* The draw still works when browser storage is disabled. */ }
  }
  function config() { return {count: Number($('group-count').value), capacity: Number($('capacity').value)}; }
  function validConfig() {
    return groupSpecs.length >= 1 && groupSpecs.length <= 52 && groupSpecs.every(g => Number.isInteger(g.capacity) && g.capacity >= 1 && g.capacity <= 200 && typeof g.name === 'string' && g.name.trim());
  }
  function setButton() {
    const labels = {ready: ['▶', 'Start draw'], running: ['Ⅱ', 'Pause draw'], paused: ['▶', 'Resume draw'], complete: ['↻', 'Shuffle again']};
    [$('start-icon').textContent, $('start-label').textContent] = labels[state];
    document.body.classList.toggle('drawing', state === 'running');
    document.body.classList.toggle('draw-complete', state === 'complete');
    document.body.dataset.drawState = state;
    $('stage-save').hidden = state !== 'complete';
    $('progress-caption').textContent = state === 'complete' ? 'DRAW FINISHED' : state === 'paused' ? 'ON HOLD' : 'DRAW PROGRESS';
    $('status-detail').textContent = state === 'complete' ? 'Groups are locked in. Your tournament starts here.' : state === 'paused' ? 'Take a breath. Resume to keep the draw going.' : state === 'running' ? 'One random pick. One new possibility.' : "Add your squads. We'll find their next match.";
    $('download').disabled = drawn === 0;
    $('copy').disabled = drawn === 0;
    $('reset').disabled = state === 'ready';
    $('edit').hidden = state === 'ready';
    $('editor').hidden = state !== 'ready';
    $('pool').hidden = state === 'ready';
  }
  function makeBoard() {
    $('board').replaceChildren();
    if (!groupSpecs.length) {
      const empty = document.createElement('div'); empty.className = 'empty-groups';
      const title = document.createElement('strong'); title.textContent = 'A fresh board. Your format.';
      const description = document.createElement('p'); description.textContent = 'Add a group or open Manage groups to create your tournament setup.';
      empty.append(title, description); $('board').append(empty); updateSelection(); return;
    }
    if (!validConfig()) return;
    const fragment = document.createDocumentFragment();
    for (let g = 0; g < groupSpecs.length; g++) {
      const capacity = groupSpecs[g].capacity;
      const card = document.createElement('article');
      card.className = 'group-card'; card.id = `group-${g}`;
      card.style.setProperty('--tint', colors[g % colors.length]);
      card.style.setProperty('--card-delay', `${Math.min(g * 35, 350)}ms`);
      const head = document.createElement('div'); head.className = 'group-header';
      const badge = document.createElement('span'); badge.className = 'group-badge'; badge.textContent = groupLabel(g).slice(6);
      const title = document.createElement('span'); title.className = 'group-name'; title.textContent = groupName(g); title.title = groupName(g);
      const selected = document.createElement('input'); selected.type = 'checkbox'; selected.className = 'group-select'; selected.checked = selectedGroups.has(g); selected.setAttribute('aria-label', `Select ${groupName(g)}`);
      selected.addEventListener('change', () => { if (selected.checked) selectedGroups.add(g); else selectedGroups.delete(g); updateSelection(); });
      const edit = document.createElement('button'); edit.className = 'edit-group'; edit.textContent = '✎'; edit.setAttribute('aria-label', `Edit ${groupName(g)}`); edit.addEventListener('click', () => openGroupSettings(g));
      const countLabel = document.createElement('span'); countLabel.className = 'group-count'; countLabel.id = `count-${g}`; countLabel.textContent = `0 / ${capacity}`;
      head.append(selected, badge, title, countLabel, edit);
      const slots = document.createElement('div'); slots.className = 'slots';
      slots.style.gridTemplateRows = `repeat(${Math.ceil(capacity / 2)}, auto)`;
      if (capacity === 1) slots.style.gridTemplateColumns = '1fr';
      for (let s = 0; s < capacity; s++) {
        const slot = document.createElement('div'); slot.className = 'slot empty'; slot.id = `slot-${g}-${s}`;
        const num = document.createElement('span'); num.className = 'slot-number'; num.textContent = String(s + 1).padStart(2, '0');
        const text = document.createElement('span'); text.className = 'slot-name';
        slot.append(num, text); slots.append(slot);
      }
      card.append(head, slots); fragment.append(card);
    }
    $('board').append(fragment);
    updateSelection();
  }
  function updateInputs(rebuild = true) {
    names = parseNames($('names').value);
    const count = groupSpecs.length, total = groupSpecs.reduce((sum, g) => sum + g.capacity, 0);
    const uniform = count > 0 && groupSpecs.every(g => g.capacity === groupSpecs[0].capacity);
    const valid = validConfig();
    $('name-count').textContent = `${names.length} squad${names.length === 1 ? '' : 's'}`;
    $('pool-count').textContent = names.length ? `${names.length} squads ready to draw` : 'Add your squads to begin';
    $('summary').textContent = names.length && valid ? `${names.length} squads. ${count} groups. ${total} available spaces.` : 'Your squads. A fresh draw. Let chance decide.';
    $('group-setup-summary').textContent = uniform ? `${count} groups · ${groupSpecs[0].capacity} squads each` : `${count} groups · ${total} total spaces`;
    $('capacity-note').textContent = !valid ? 'Create your groups with Manage groups.' : `${total} available spaces${names.length > total ? ` · ${names.length - total} more needed` : ''}`;
    $('capacity-note').classList.toggle('error', !valid || names.length > total);
    if (rebuild) makeBoard();
    updateProgress(); save();
  }
  function updateProgress() {
    $('progress-text').textContent = `${drawn} / ${names.length} drawn`;
    const percentage = names.length ? drawn / names.length * 100 : 0;
    $('progress-fill').style.width = `${percentage}%`;
    $('progress-percent').replaceChildren(document.createTextNode(String(Math.round(percentage))), Object.assign(document.createElement('span'), {textContent: '%'}));
    $('orbit-progress').style.strokeDashoffset = String(188.496 * (1 - percentage / 100));
    $('remaining-count').textContent = String(names.length - drawn);
    $('placed-group-count').textContent = String(groups.filter(g => g.length > 0).length);
    $('progress-track').setAttribute('aria-valuenow', String(Math.round(percentage)));
    $('full-count').textContent = `${groups.filter((g, i) => g.length === groupSpecs[i]?.capacity).length} / ${groupSpecs.length} full`;
  }
  function renderPool() {
    const used = new Set(picks.slice(0, drawn).map(p => p.id));
    const fragment = document.createDocumentFragment();
    names.forEach((name, id) => {
      if (used.has(id)) return;
      const li = document.createElement('li'); li.id = `pool-${id}`; li.title = name;
      const number = document.createElement('span'); number.textContent = String(id + 1).padStart(3, '0');
      const label = document.createElement('span'); label.textContent = name;
      li.append(number, label); fragment.append(li);
    });
    $('pool').replaceChildren(fragment);
    updatePoolCount();
  }
  function updatePoolCount() {
    const left = names.length - drawn;
    $('pool-count').textContent = `${left} squad${left === 1 ? '' : 's'} remaining`;
    if (left === 0) {
      const li = document.createElement('li'); li.className = 'pool-empty'; li.textContent = 'All squads have their spot. Your groups are ready.'; $('pool').replaceChildren(li);
    }
  }
  function fly(source, target, name) {
    const speed = Number($('speed').value);
    if (reducedMotion || speed < 150 || !source) return;
    let a = source.getBoundingClientRect();
    const b = target.getBoundingClientRect(), poolBounds = $('pool').getBoundingClientRect();
    if (a.top < poolBounds.top || a.bottom > poolBounds.bottom) a = document.querySelector('.sidebar .section-heading').getBoundingClientRect();
    if (a.top < 0 || a.bottom > window.innerHeight || b.top < 0 || b.bottom > window.innerHeight) return;
    const chip = document.createElement('div'); chip.className = 'fly-chip'; chip.textContent = name;
    chip.style.left = `${a.left}px`; chip.style.top = `${a.top}px`; document.body.append(chip);
    const duration = Math.min(320, speed * .75); chip.style.transitionDuration = `${duration}ms`;
    requestAnimationFrame(() => requestAnimationFrame(() => { chip.style.transform = `translate(${b.left - a.left}px, ${b.top - a.top}px)`; chip.style.opacity = '0'; }));
    setTimeout(() => chip.remove(), duration + 100);
  }
  function schedule() {
    clearTimeout(timer);
    const run = currentRun;
    timer = setTimeout(() => { if (run === currentRun && state === 'running') step(); }, Number($('speed').value));
  }
  function step() {
    if (state !== 'running') return;
    const pick = picks[drawn];
    if (!pick) { finish(); return; }
    const slot = $(`slot-${pick.group}-${pick.slot}`), source = $(`pool-${pick.id}`);
    fly(source, slot, pick.name);
    document.querySelectorAll('.group-card.active').forEach(el => el.classList.remove('active'));
    document.querySelectorAll('.slot.new').forEach(el => el.classList.remove('new'));
    $(`group-${pick.group}`).classList.add('active');
    slot.classList.remove('empty'); slot.classList.add('new'); slot.querySelector('.slot-name').textContent = pick.name; slot.title = pick.name;
    groups[pick.group].push(pick.name); drawn++;
    $(`count-${pick.group}`).textContent = `${groups[pick.group].length} / ${groupSpecs[pick.group].capacity}`;
    if (source) source.remove();
    $('status-label').textContent = 'LIVE DRAW · CURRENT PICK'; $('current-pick').textContent = pick.name;
    if (!reducedMotion && Number($('speed').value) >= 150) {
      $('current-pick').getAnimations().forEach(animation => animation.cancel());
      $('current-pick').animate([{opacity: 0, transform: 'translateY(13px)', filter: 'blur(4px)'}, {opacity: 1, transform: 'translateY(0)', filter: 'blur(0)'}], {duration: Math.min(350, Number($('speed').value) * .8), easing: 'cubic-bezier(.16,1,.3,1)'});
    }
    $('current-group').hidden = false; $('current-group').textContent = groupName(pick.group);
    $('board-note').textContent = `${drawn} placed · ${names.length - drawn} to go`;
    updateProgress(); updatePoolCount(); setButton();
    if (drawn >= picks.length) finish(); else schedule();
  }
  function finish() {
    clearTimeout(timer); state = 'complete'; setButton();
    $('status-label').textContent = 'DRAW COMPLETE'; $('current-pick').textContent = 'The stage is set.'; $('current-group').hidden = true;
    $('current-pick').getAnimations().forEach(animation => animation.cancel());
    if (!reducedMotion) $('current-pick').animate([{opacity: 0, transform: 'translateY(10px)'}, {opacity: 1, transform: 'translateY(0)'}], {duration: 600, easing: 'cubic-bezier(.16,1,.3,1)'});
    $('board-note').textContent = 'Draw complete. Download your groups or shuffle again.';
    message('Draw complete! Your CSV is ready to download.');
    celebrate();
  }
  function celebrate() {
    if (reducedMotion) return;
    const layer = document.createElement('div'); layer.className = 'celebration'; layer.setAttribute('aria-hidden', 'true');
    for (let i = 0; i < 42; i++) {
      const particle = document.createElement('i');
      particle.style.setProperty('--x', `${Math.random() * 100}vw`);
      particle.style.setProperty('--drift', `${(Math.random() - .5) * 260}px`);
      particle.style.setProperty('--spin', `${(Math.random() - .5) * 1000}deg`);
      particle.style.setProperty('--delay', `${Math.random() * .4}s`);
      particle.style.setProperty('--duration', `${1.8 + Math.random()}s`);
      layer.append(particle);
    }
    document.body.append(layer); setTimeout(() => layer.remove(), 3400);
  }
  function reset() {
    clearTimeout(timer); currentRun++; state = 'ready'; drawn = 0; picks = []; groups = [];
    document.querySelectorAll('.fly-chip').forEach(el => el.remove());
    document.querySelectorAll('.celebration').forEach(el => el.remove());
    $('status-label').textContent = 'READY WHEN YOU ARE'; $('current-pick').textContent = 'Let the draw begin.'; $('current-group').hidden = true;
    $('current-pick').getAnimations().forEach(animation => animation.cancel());
    $('board-note').textContent = 'Add squads on the left, then start your draw.';
    $('pool').replaceChildren(); $('message').hidden = true; setButton(); updateInputs();
  }
  function start() {
    if (state === 'running') {
      clearTimeout(timer); state = 'paused'; $('status-label').textContent = 'DRAW PAUSED'; $('board-note').textContent = 'Draw paused. Resume whenever you’re ready.'; setButton(); return;
    }
    if (state === 'paused') { state = 'running'; $('status-label').textContent = 'LIVE DRAW · CURRENT PICK'; setButton(); schedule(); return; }
    names = parseNames($('names').value);
    try { picks = createDrawForGroups(names, groupSpecs); }
    catch (error) { message(error.message, true); return; }
    clearTimeout(timer); currentRun++; drawn = 0; groups = Array.from({length: groupSpecs.length}, () => []);
    makeBoard(); state = 'running'; renderPool(); setButton(); updateProgress();
    $('status-label').textContent = 'LIVE DRAW'; $('current-pick').textContent = 'Drawing your squads…'; $('current-group').hidden = true;
    step();
  }
  function updateSelection() {
    const count = selectedGroups.size;
    $('selection-count').textContent = `${count} selected`;
    $('select-all-groups').checked = groupSpecs.length > 0 && count === groupSpecs.length;
    $('select-all-groups').indeterminate = count > 0 && count < groupSpecs.length;
    $('select-all-groups').disabled = groupSpecs.length === 0;
    $('delete-groups').disabled = count === 0;
    $('delete-groups').textContent = count ? `Delete selected (${count})` : 'Delete selected';
    $('add-group').disabled = groupSpecs.length >= 52;
    groupSpecs.forEach((g, i) => {
      const card = $(`group-${i}`); if (!card) return;
      card.classList.toggle('selected', selectedGroups.has(i));
      card.querySelector('.group-select').checked = selectedGroups.has(i);
    });
  }
  function dialogError(text = '') { $('group-dialog-error').textContent = text; $('group-dialog-error').hidden = !text; }
  function renderGroupDraft() {
    const fragment = document.createDocumentFragment();
    draftGroups.forEach((g, i) => {
      const row = document.createElement('div'); row.className = 'group-edit-row';
      const name = document.createElement('input'); name.type = 'text'; name.value = g.name; name.maxLength = 80; name.id = `draft-name-${i}`; name.setAttribute('aria-label', `Group ${i + 1} name`); name.addEventListener('input', () => { g.name = name.value; });
      const cap = document.createElement('input'); cap.type = 'number'; cap.min = 1; cap.max = 200; cap.value = g.capacity; cap.setAttribute('aria-label', `Group ${i + 1} squad limit`); cap.addEventListener('input', () => { g.capacity = Number(cap.value); });
      row.append(name, cap); fragment.append(row);
    });
    $('group-edit-list').replaceChildren(fragment);
  }
  function openGroupSettings(focusIndex) {
    if (state === 'running') start();
    draftGroups = groupSpecs.map(g => ({...g}));
    $('group-count').value = groupSpecs.length || 1;
    $('capacity').value = groupSpecs[0]?.capacity || 12;
    dialogError(); renderGroupDraft(); $('group-dialog').showModal();
    if (Number.isInteger(focusIndex)) $(`draft-name-${focusIndex}`)?.focus();
  }
  function applyGroupChanges(next) {
    groupSpecs = next; selectedGroups.clear();
    $('group-count').value = next.length || 1;
    reset();
  }
  ['manage-groups', 'sidebar-manage'].forEach(id => $(id).addEventListener('click', () => openGroupSettings()));
  ['close-groups', 'cancel-groups'].forEach(id => $(id).addEventListener('click', () => $('group-dialog').close()));
  $('generate-groups').addEventListener('click', () => {
    const {count, capacity} = config();
    if (!Number.isInteger(count) || count < 1 || count > 52 || !Number.isInteger(capacity) || capacity < 1 || capacity > 200) { dialogError('Use 1–52 groups and 1–200 squads per group.'); return; }
    draftGroups = standardGroups(count, capacity); dialogError(); renderGroupDraft();
  });
  $('save-groups').addEventListener('click', () => {
    if (draftGroups.length > 52 || draftGroups.some(g => !g.name.trim() || !Number.isInteger(g.capacity) || g.capacity < 1 || g.capacity > 200)) { dialogError('Each group needs a name and a squad limit between 1 and 200.'); return; }
    const next = draftGroups.map(g => ({name: g.name.trim(), capacity: g.capacity}));
    if (new Set(next.map(g => g.name.toLocaleLowerCase())).size !== next.length) { dialogError('Give each group a unique name.'); return; }
    if (JSON.stringify(next) !== JSON.stringify(groupSpecs)) applyGroupChanges(next);
    $('group-dialog').close(); message('Group settings saved.');
  });
  $('add-group').addEventListener('click', () => {
    if (groupSpecs.length >= 52) { message('You can create up to 52 groups.', true); return; }
    let n = 0; while (groupSpecs.some(g => g.name.toLocaleLowerCase() === groupLabel(n).toLocaleLowerCase())) n++;
    const capacity = Number($('capacity').value);
    applyGroupChanges([...groupSpecs, {name: groupLabel(n), capacity: Number.isInteger(capacity) && capacity >= 1 && capacity <= 200 ? capacity : 12}]);
    message('Group added. Edit its name and squad limit with the pencil button.');
  });
  $('select-all-groups').addEventListener('change', () => {
    selectedGroups.clear(); if ($('select-all-groups').checked) groupSpecs.forEach((g, i) => selectedGroups.add(i)); updateSelection();
  });
  $('delete-groups').addEventListener('click', () => {
    const count = selectedGroups.size; if (!count) return;
    applyGroupChanges(groupSpecs.filter((g, i) => !selectedGroups.has(i)));
    message(`${count} group${count === 1 ? '' : 's'} deleted. Your squad list is kept.`);
  });
  $('start').addEventListener('click', start);
  $('stage-save').addEventListener('click', () => $('download').click());
  $('reset').addEventListener('click', reset);
  $('edit').addEventListener('click', () => { reset(); $('names').focus(); });
  $('names').addEventListener('input', () => updateInputs(false));
  $('speed').addEventListener('change', () => { save(); if (state === 'running') schedule(); });
  $('clear').addEventListener('click', () => { $('names').value = ''; updateInputs(false); $('names').focus(); });
  $('sample').addEventListener('click', () => {
    if ($('names').value.trim()) { message('Clear your current list first to load the example.'); return; }
    $('names').value = Array.from({length: 108}, (_, i) => `Squad ${String(i + 1).padStart(3, '0')}`).join('\n');
    $('group-count').value = 9; $('capacity').value = 12;
    groupSpecs = standardGroups(9, 12); selectedGroups.clear(); updateInputs();
  });
  $('download').addEventListener('click', () => {
    const blob = new Blob([toCSV(groups, groupSpecs.map(g => g.name))], {type: 'text/csv;charset=utf-8;'});
    const url = URL.createObjectURL(blob), link = document.createElement('a');
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    link.href = url; link.download = `squad-shuffle-${state === 'complete' ? '' : 'partial-'}${stamp}.csv`;
    document.body.append(link); link.click(); link.remove(); setTimeout(() => URL.revokeObjectURL(url), 5000);
    message(state === 'complete' ? 'CSV downloaded.' : `Partial CSV downloaded (${drawn} squads drawn so far).`);
  });
  $('copy').addEventListener('click', async () => {
    const text = groups.map((g, i) => `${groupName(i)}\n${g.map((n, j) => `${j + 1}. ${n}`).join('\n')}`).join('\n\n');
    try { await navigator.clipboard.writeText(text); message('Results copied to clipboard.'); }
    catch { message('Clipboard unavailable. Use Download CSV to save your results.', true); }
  });
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey) || 'null');
    if (saved && typeof saved.names === 'string') {
      $('names').value = saved.names;
      if (Number.isInteger(Number(saved.count)) && Number(saved.count) >= 1 && Number(saved.count) <= 52) $('group-count').value = saved.count;
      if (Number.isInteger(Number(saved.capacity)) && Number(saved.capacity) >= 1 && Number(saved.capacity) <= 200) $('capacity').value = saved.capacity;
      if (['1600','800','400','150','30'].includes(saved.speed)) $('speed').value = saved.speed;
      if (Array.isArray(saved.groups) && saved.groups.length <= 52 && saved.groups.every(g => typeof g.name === 'string' && g.name.trim() && g.name.length <= 80 && Number.isInteger(g.capacity) && g.capacity >= 1 && g.capacity <= 200)) groupSpecs = saved.groups.map(g => ({name: g.name, capacity: g.capacity}));
      else groupSpecs = standardGroups(config().count, config().capacity);
    }
  } catch { /* Ignore unavailable storage or old settings. */ }
  if (!groupSpecs.length && !localStorageHasGroups()) groupSpecs = standardGroups(config().count, config().capacity);
  function localStorageHasGroups() { try { return Array.isArray(JSON.parse(localStorage.getItem(storageKey) || 'null')?.groups); } catch { return false; } }
  updateInputs(); setButton();
})();
