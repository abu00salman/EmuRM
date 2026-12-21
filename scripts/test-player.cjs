/**
 * Real-browser regression test for the player, on a real NES core. The test cartridge is
 * assembled here: its backdrop colour steps through a table twice a second (mode 0) or once
 * per press of player 1's A (mode 1), and turns red while player 2 holds A.
 *   npm run build && npx serve out -l 4173 &   then   npm run test:player
 */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { open, add, play, colour, near, rows, url } = require('./player-harness.cjs');

function cartridge(mode) {
  const code = [], labels = {}, fixes = [];
  const e = (...b) => code.push(...b);
  const at = (n) => { labels[n] = code.length; };
  const rel = (op, n) => { e(op, 0); fixes.push([code.length - 1, n, false]); };
  const abs = (op, n) => { e(op, 0, 0); fixes.push([code.length - 2, n, true]); };
  e(0x78, 0xd8, 0xa2, 0xff, 0x9a, 0xa9, 0, 0x8d, 0, 0x20, 0x8d, 1, 0x20); // init, screen off
  e(0x85, 0x10, 0x85, 0x11, 0x85, 0x22, 0x85, 0x23);
  for (const n of ['w1', 'w2', 'frame']) { at(n); e(0x2c, 2, 0x20); rel(0x10, n); } // wait vblank
  e(0xe6, 0x10, 0xa5, 0x10, 0x29, 0x1f); rel(0xd0, 'pads'); e(0xe6, 0x11); // $11: +1 per 32 frames
  at('pads'); e(0xa9, 1, 0x8d, 0x16, 0x40, 0xa9, 0, 0x8d, 0x16, 0x40);
  e(0xad, 0x16, 0x40, 0x29, 1, 0x85, 0x20, 0xad, 0x17, 0x40, 0x29, 1, 0x85, 0x21);
  e(0xa5, 0x20); rel(0xf0, 'held'); e(0xa5, 0x23); rel(0xd0, 'held'); e(0xe6, 0x22); // $22: presses
  at('held'); e(0xa5, 0x20, 0x85, 0x23, 0xa5, 0x21); rel(0xf0, 'index'); e(0xa9, 0x16); abs(0x4c, 'paint');
  at('index'); e(0xa5, mode ? 0x22 : 0x11, 0x29, 7, 0xaa); abs(0xbd, 'table');
  at('paint'); e(0xa2, 0x3f, 0x8e, 6, 0x20, 0xa2, 0, 0x8e, 6, 0x20, 0x8d, 7, 0x20, 0x8e, 6, 0x20, 0x8e, 6, 0x20); abs(0x4c, 'frame');
  at('table'); e(0x0f, 0x01, 0x0a, 0x13, 0x2c, 0x28, 0x10, 0x30);
  for (const [pos, n, absolute] of fixes) {
    if (absolute) { const a = 0x8000 + labels[n]; code[pos] = a & 255; code[pos + 1] = a >> 8; } else code[pos] = (labels[n] - pos - 1) & 255;
  }
  const rom = Buffer.alloc(16 + 0x4000 + 0x2000);
  rom.set([0x4e, 0x45, 0x53, 0x1a, 1, 1]);
  rom.set(code, 16);
  for (let i = 0; i < 3; i++) rom.writeUInt16LE(0x8000, 16 + 0x3ffa + i * 2);
  return { name: `Test ${mode}.nes`, mimeType: 'application/octet-stream', buffer: rom };
}

/** Atari 2600: a proper 262-line frame in one solid colour. */
function atari() {
  const rom = Buffer.alloc(4096, 0xea);
  const init = [0x78, 0xd8, 0xa2, 0xff, 0x9a];
  rom.set([...init, 0xa9, 2, 0x85, 2, 0x85, 0, 0x85, 2, 0x85, 2, 0x85, 2, 0xa9, 0, 0x85, 0, 0x85, 1, 0xa9, 0x46, 0x85, 9, 0xa2, 0xff,
    0x85, 2, 0xca, 0xd0, 0xfb, 0x85, 2, 0x85, 2, 0x85, 2, 0x85, 2, 0x4c, init.length, 0xf0]);
  for (let i = 0; i < 3; i++) rom.writeUInt16LE(0xf000, 4090 + i * 2);
  return { name: 'Atari.a26', mimeType: 'application/octet-stream', buffer: rom };
}

const TABLE = [[0, 0, 0], [36, 24, 142], [0, 81, 0], [130, 0, 243], [60, 190, 255], [243, 190, 60], [190, 190, 190], [255, 255, 255]];
const step = (c) => TABLE.reduce((best, t, i) => { const d = t.reduce((n, v, k) => n + Math.abs(v - c[k]), 0); return d < best[0] ? [d, i] : best; }, [1e9, -1])[1];
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (what, fn, ms = 8000) => { const end = Date.now() + ms; let v; while (Date.now() < end) { v = await fn(); if (v) return v; await wait(60); } assert.fail(`Timed out: ${what}`); };

(async () => {
  const { browser, page, errors } = await open();
  const ok = (m) => console.log('ok -', m);
  try {
    const clock = await add(page, 'nes', cartridge(0));
    await play(page, clock);
    const now = async () => step(await colour(page));

    // Slots: saved from the menu, with a picture
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: 'Save and load' }).click();
    await page.getByRole('button', { name: 'Save', exact: true }).nth(6).click();
    const saved = await until('slot 7 stored', async () => (await rows(page, 'states')).find((s) => s.slot === '7'));
    assert(saved.state > 100, `state has data (${saved.state} bytes)`);
    assert(saved.thumbnail > 50, 'slot has a preview picture');
    assert.equal(saved.coreId, 'fceumm');
    ok('nine slots, preview picture, core recorded');
    await page.keyboard.press('Escape');

    // Rewind: the clock must run backwards, then forwards again
    await wait(5000);
    const seen = [];
    let last = await now();
    await page.keyboard.down('Backspace');
    const end = Date.now() + 1500; // well inside the history recorded so far
    while (Date.now() < end) { const s = await now(); if (s !== last) { seen.push((s - last + 8) % 8); last = s; } }
    assert(await page.getByText('Rewinding', { exact: true }).isVisible());
    await page.keyboard.up('Backspace');
    assert(seen.length >= 2 && seen.every((d) => d >= 5), `clock runs backwards while held (steps ${seen})`);
    last = await now();
    const forward = await until('clock moves on after release', async () => { const s = await now(); return s !== last && { d: (s - last + 8) % 8 }; });
    assert(forward.d <= 3, 'clock runs forwards after release');
    ok(`rewind (steps back: ${seen.map((d) => d - 8)})`);

    // Speeds
    const rate = async (ms) => { let n = 0, l = await now(); const e = Date.now() + ms; while (Date.now() < e) { const s = await now(); if (s !== l) { n += (s - l + 8) % 8; l = s; } } return n / ms * 1000; };
    const normal = await rate(3000);
    await page.keyboard.press('F7');
    const slow = await rate(4000);
    await page.keyboard.press('F7');
    await page.keyboard.press('Tab');
    const fast = await rate(3000);
    await page.keyboard.press('Tab');
    assert(slow < normal * 0.6, `slow motion is slower (${slow} vs ${normal})`);
    assert(fast > normal * 1.5, `fast forward is faster (${fast} vs ${normal})`);
    ok(`speeds: slow ${slow.toFixed(2)}, normal ${normal.toFixed(2)}, fast ${fast.toFixed(2)} steps/s`);

    // Player 2 on the shared keyboard
    await page.keyboard.down('h');
    await until('player 2 A turns the screen red', async () => { const [r, g, b] = await colour(page); return r > 120 && g < 70 && b < 40; });
    await page.keyboard.up('h');
    ok('player 2 keyboard');

    // Cheats: freeze $11 at 7 (white), then switch off
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: 'Cheats', exact: true }).click();
    await page.getByLabel('Name').fill('Freeze');
    await page.getByLabel('Code').fill('<bad>');
    await page.getByRole('button', { name: 'Add cheat' }).click();
    await page.getByText(/doesn't look like a cheat/).waitFor();
    await page.getByLabel('Code').fill('0011:07');
    await page.getByRole('button', { name: 'Add cheat' }).click();
    await page.getByRole('switch', { name: 'Freeze' }).waitFor();
    await page.getByRole('button', { name: 'Close menu' }).click();
    await wait(800);
    // The cartridge bumps the value right after the cheat writes it, so one frame in 32 shows the next step.
    let hits = 0;
    for (let i = 0; i < 12; i++) { if (near(await colour(page), TABLE[7])) hits++; await wait(230); }
    assert(hits >= 10, `cheat holds the clock at 7 (${hits}/12)`);
    await page.reload();
    await page.waitForFunction(() => document.body.dataset.playing === 'true');
    await wait(1500);
    hits = 0;
    for (let i = 0; i < 12; i++) { if (near(await colour(page), TABLE[7])) hits++; await wait(230); }
    assert(hits >= 10, `cheat is still on after reopening the game (${hits}/12)`);
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: 'Cheats', exact: true }).click();
    await page.getByRole('switch', { name: 'Freeze' }).click();
    await page.getByRole('button', { name: 'Close menu' }).click();
    await until('clock runs again with the cheat off', async () => !near(await colour(page), TABLE[7]), 4000);
    ok('cheats: validate, apply live, persist, switch off');

    // Load, then take the load back
    await page.keyboard.press('F2');
    await page.getByText('Saved to slot 1').waitFor();
    await page.keyboard.press('F4');
    await page.getByText('Loaded slot 1').waitFor();
    await page.getByRole('button', { name: 'Undo' }).click();
    await page.getByText('Back to where you were').waitFor();
    ok('undo load');

    // Auto-fire: one long press must count as many
    await add(page, 'nes', cartridge(1));
    const id = (await until('second game added', async () => (await rows(page, 'games')).find((g) => g.title === 'Test 1'))).id;
    await play(page, id);
    await wait(600);
    const count = async (ms) => { let n = 0, l = await now(); await page.keyboard.down('x'); const e = Date.now() + ms; while (Date.now() < e) { const s = await now(); if (s !== l) { n++; l = s; } } await page.keyboard.up('x'); return n; };
    assert.equal(await count(1500), 1, 'without auto-fire a hold is one press');
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: 'Controls', exact: true }).click();
    await page.getByRole('button', { name: 'A', exact: true }).click();
    await wait(2500);
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => document.body.dataset.playing === 'true');
    await wait(500);
    const turbo = await count(1500);
    assert(turbo >= 5, `auto-fire repeats (${turbo} changes seen)`);
    ok(`auto-fire (${turbo} colour changes in 1.5 s)`);

    // A slot made by one core must not be fed to another
    await page.keyboard.press('F2');
    await page.getByText('Saved to slot 1').waitFor();
    await page.goto(new URL('library/', url).href);
    await page.evaluate(async (game) => {
      const d = await new Promise((r) => { const q = indexedDB.open('emurm'); q.onsuccess = () => r(q.result); });
      const s = d.transaction('games', 'readwrite').objectStore('games');
      await new Promise((r) => { const q = s.get(game); q.onsuccess = () => { s.put({ ...q.result, coreId: 'nestopia' }).onsuccess = r; }; });
      d.close();
    }, id);
    await play(page, id);
    await wait(800);
    await page.keyboard.press('F4');
    await page.getByText(/made with another emulator core/).waitFor();
    ok('other core: runs, and refuses the wrong slot');

    // The bundled, older Atari core must use the save folder the engine reads
    await play(page, await add(page, 'a2600', atari()));
    await wait(1000);
    await page.keyboard.press('F2');
    await page.getByText('Saved to slot 1').waitFor({ timeout: 8000 });
    await page.keyboard.press('F4');
    await page.getByText('Loaded slot 1').waitFor({ timeout: 8000 });
    ok('Atari 2600 saves and loads');

    // Backup, wipe, restore
    await page.goto(new URL('settings/', url).href);
    const before = { games: (await rows(page, 'games')).length, states: await rows(page, 'states') };
    const [file] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: /^Back up everything/ }).click()]);
    const zip = await file.path();
    require('node:child_process').execFileSync('python3', ['-c', 'import sys,zipfile; z=zipfile.ZipFile(sys.argv[1]); assert z.testzip() is None and len(z.namelist())>3', zip]);
    const buffer = fs.readFileSync(zip);
    const fresh = await open();
    try {
      await fresh.page.goto(new URL('settings/', url).href);
      const restore = (b) => fresh.page.getByLabel('Restore a backup').setInputFiles({ name: 'b.zip', mimeType: 'application/zip', buffer: b });
      const broken = Buffer.from(buffer);
      broken[buffer.indexOf('emurm-backup.json') + 40] ^= 0xff;
      await restore(broken);
      await fresh.page.getByText(/isn't an EmuRM backup/).waitFor();
      await restore(buffer);
      await fresh.page.getByText(`Restored ${before.games} games`, { exact: false }).waitFor();
      const states = await rows(fresh.page, 'states');
      assert.deepEqual(states.map((s) => [s.key, s.state, s.coreId]).sort(), before.states.map((s) => [s.key, s.state, s.coreId]).sort());
      await play(fresh.page, clock);
      await wait(800);
      await fresh.page.keyboard.press('Escape');
      await fresh.page.getByRole('button', { name: 'Save and load' }).click();
      await fresh.page.getByRole('button', { name: 'Load', exact: true }).nth(7).click();
      await fresh.page.getByText('Loaded slot 7').waitFor();
      assert.deepEqual(fresh.errors, []);
      ok('backup restores on a clean device and its slot loads; damaged file refused');
    } finally { await fresh.browser.close(); }
    assert.deepEqual(errors, [], 'no page errors');
  } catch (e) {
    await page.screenshot({ path: 'test-player-failure.png' }).catch(() => {});
    throw e;
  } finally { await browser.close(); }
})().catch((e) => { console.error(e); process.exitCode = 1; });
