(function (root) {
  'use strict';
  const parseNames = text => String(text).split(/\r?\n/).map(n => n.trim()).filter(Boolean);
  function groupLabel(index) {
    let label = '';
    for (let n = index + 1; n > 0; n = Math.floor((n - 1) / 26)) label = String.fromCharCode(65 + (n - 1) % 26) + label;
    return `Group ${label}`;
  }
  function shuffle(items, random = Math.random) {
    const result = items.slice();
    for (let i = result.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      [result[i], result[j]] = [result[j], result[i]];
    }
    return result;
  }
  function createDraw(names, count, capacity, random = Math.random) {
    if (!Number.isInteger(count) || count < 1 || count > 52) throw new Error('Choose between 1 and 52 groups.');
    if (!Number.isInteger(capacity) || capacity < 1 || capacity > 200) throw new Error('Choose between 1 and 200 squads per group.');
    return createDrawForGroups(names, Array.from({length: count}, (_, i) => ({name: groupLabel(i), capacity})), random);
  }
  function createDrawForGroups(names, specs, random = Math.random) {
    if (!specs.length || specs.length > 52) throw new Error('Create between 1 and 52 groups first.');
    if (specs.some(g => !Number.isInteger(g.capacity) || g.capacity < 1 || g.capacity > 200)) throw new Error('Choose between 1 and 200 squads per group.');
    const count = specs.length, total = specs.reduce((sum, g) => sum + g.capacity, 0);
    if (!names.length) throw new Error('Add at least one squad to start the draw.');
    if (names.length > 2000) throw new Error('Please use 2,000 squads or fewer.');
    if (total < names.length) throw new Error(`Not enough spaces. Add more groups or increase squads per group (${total} spaces for ${names.length} squads).`);
    const keys = names.map(n => n.toLocaleLowerCase());
    if (new Set(keys).size !== names.length) throw new Error('Duplicate squad names found. Give every squad a unique name.');
    const pool = shuffle(names.map((name, id) => ({name, id})), random);
    const picks = [];
    const sizes = Array(count).fill(0);
    // A fresh random group order each round keeps groups balanced and the next destination unpredictable.
    while (pool.length) {
      for (const group of shuffle(Array.from({length: count}, (_, i) => i), random)) {
        if (!pool.length) break;
        if (sizes[group] >= specs[group].capacity) continue;
        picks.push({...pool.pop(), group, slot: sizes[group]++});
      }
    }
    return picks;
  }
  function csvCell(value) {
    let str = String(value);
    // Keep spreadsheet applications from interpreting a squad name as a formula.
    if (/^[\s]*[=+@-]/.test(str) || /^[\t\r\n]/.test(str)) str = "'" + str;
    return '"' + str.replace(/"/g, '""') + '"';
  }
  function toCSV(groups, labels = []) {
    const rows = [['Group', 'Slot', 'Squad']];
    groups.forEach((names, g) => names.forEach((name, s) => rows.push([labels[g] || groupLabel(g), s + 1, name])));
    return '\uFEFF' + rows.map(row => row.map(csvCell).join(',')).join('\r\n') + '\r\n';
  }
  const api = {parseNames, groupLabel, shuffle, createDraw, createDrawForGroups, toCSV};
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.SquadDraw = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
