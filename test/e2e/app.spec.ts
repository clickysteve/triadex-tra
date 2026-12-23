import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { mockMidi, tapAudio } from './midi-mock';

const problems: string[] = [];
test.beforeEach(async ({ page }) => {
  problems.length = 0;
  page.on('pageerror', (e) => problems.push(e.message));
  page.on('console', (m) => m.type() === 'error' && problems.push(m.text()));
  await page.addInitScript(mockMidi);
  await page.addInitScript(tapAudio);
  await page.goto('/');
  await page.evaluate(() => document.fonts.ready);
});
test.afterEach(() => expect(problems).toEqual([]));

const slide = (page: Page, name: string) => page.getByRole('slider', { name, exact: true });
const beat = async (page: Page) => Number(/BEAT (\d+)/.exec((await page.locator('.saying').textContent()) ?? '')?.[1] ?? 0);
const loudness = (page: Page) => page.evaluate(() => (window as unknown as { loudness?: () => number }).loudness?.() ?? 0);
const load = async (page: Page, name: string) => {
  await page.getByRole('button', { name: 'BOOKLET', exact: true }).click();
  await page.getByRole('button', { name, exact: true }).click();
  await page.getByRole('button', { name: 'Close BOOKLET' }).click();
};
const sent = (page: Page) => page.evaluate(() => (window as unknown as { midiSent: { port: string; data: number[]; time: number }[] }).midiSent);

test('starts, makes a sound, holds its note, and stops', async ({ page }) => {
  expect(await loudness(page)).toBe(0);
  await page.getByRole('button', { name: 'START' }).first().click();
  await expect.poll(() => beat(page)).toBeGreaterThan(4);
  await expect.poll(() => loudness(page)).toBeGreaterThan(0.01);
  await page.keyboard.press('Escape');
  await expect(page.locator('.saying')).toHaveText('OFF');
  await expect.poll(() => loudness(page), { timeout: 9000 }).toBeLessThan(0.0005);

  await load(page, 'SCALE');
  await expect.poll(() => beat(page)).toBeGreaterThan(2);
  await page.getByRole('button', { name: 'HOLD', exact: true }).click();
  await page.waitForTimeout(250);
  const at = await beat(page);
  await page.waitForTimeout(400);
  expect(await beat(page)).toBe(at);
  expect(await loudness(page)).toBeGreaterThan(0.01);
  await page.getByRole('button', { name: 'STEP', exact: true }).click();
  await expect.poll(() => beat(page)).toBe(at + 1);
});

test('slides answer to mouse and keys, and to undo', async ({ page }) => {
  const a = slide(page, 'Interval A');
  await expect(a).toHaveAttribute('aria-valuetext', 'B1');
  await a.focus();
  await page.keyboard.press('ArrowDown');
  await expect(a).toHaveAttribute('aria-valuetext', 'B2');
  await page.keyboard.press('Home');
  await expect(a).toHaveAttribute('aria-valuetext', 'OFF');
  const box = (await a.boundingBox())!;
  const y = (row: number) => box.y + (box.height * (row + 0.5)) / 48;
  await page.mouse.move(box.x + box.width / 2, y(0));
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2, y(20), { steps: 5 });
  await page.mouse.move(box.x + 60, y(47), { steps: 5 });
  await page.mouse.up();
  await expect(a).toHaveAttribute('aria-valuetext', 'N16');
  await page.keyboard.press('Control+z');
  await expect(a).not.toHaveAttribute('aria-valuetext', 'N16');
  const tempo = slide(page, 'TEMPO');
  await tempo.focus();
  await page.keyboard.press('End');
  await expect(tempo).toHaveAttribute('aria-valuetext', '1662 beats a minute');
});

test('Classic Mode shows only the original, and gives everything back', async ({ page }) => {
  const mode = page.getByRole('button', { name: 'CLASSIC MODE' });
  await mode.click();
  await expect(page.getByRole('slider')).toHaveCount(12);
  await expect(page.locator('.chorus')).toBeHidden();
  await expect(page.locator('.lamp:visible')).toHaveCount(40);
  const z = slide(page, 'Theme Z');
  const box = (await z.boundingBox())!;
  await page.mouse.click(box.x + box.width / 2, box.y + box.height - 2);
  await expect(z).toHaveAttribute('aria-valuetext', 'B31');
  await z.focus();
  await page.keyboard.press('ArrowDown');
  await expect(z).toHaveAttribute('aria-valuetext', 'B31');
  await page.reload();
  await expect(page.locator('.chorus')).toBeHidden();
  await mode.click();
  await expect(page.locator('.chorus')).toBeVisible();
  await expect(page.getByRole('combobox', { name: 'Voice of Muse 3' })).toHaveValue('bell');
});

test('the second cabinet: choose a Muse, switch it, canon, lock, poke', async ({ page }) => {
  await page.keyboard.press('4');
  await expect(slide(page, 'Interval A')).toHaveAttribute('aria-valuetext', 'OFF');
  await page.keyboard.press('3');
  await page.getByRole('button', { name: 'CANON' }).click();
  await page.keyboard.press('4');
  await expect(slide(page, 'Interval A')).toHaveAttribute('aria-valuetext', 'B17');
  await expect(page.getByRole('button', { name: 'Muse 4 sounds' })).toHaveAttribute('aria-pressed', 'true');
  const w = page.locator('.letter').nth(4);
  await w.click();
  await expect(w).toHaveAttribute('aria-pressed', 'true');
  const theme = await slide(page, 'Theme W').getAttribute('aria-valuetext');
  await page.keyboard.press('n');
  await expect(slide(page, 'Theme W')).toHaveAttribute('aria-valuetext', theme!);
  const lamp = page.locator('.slit.p3 .lamp').nth(20);
  const was = await lamp.evaluate((e) => e.classList.contains('on'));
  await lamp.click();
  await expect.poll(() => lamp.evaluate((e) => e.classList.contains('on'))).toBe(!was);
});

test('a recorded take plays itself back', async ({ page }) => {
  await page.getByRole('button', { name: 'RECORD' }).click();
  await expect.poll(() => beat(page)).toBeGreaterThan(3);
  const z = slide(page, 'Theme Z');
  await z.focus();
  await page.keyboard.press('End');
  await page.keyboard.press('ArrowUp');
  await page.getByRole('button', { name: 'STOP', exact: true }).click();
  await expect(page.locator('.toast')).toContainText('Recorded 2 moves');
  await page.keyboard.press('Escape');
  await expect(z).toHaveAttribute('aria-valuetext', 'OFF');
  await page.keyboard.press('s');
  await expect.poll(() => z.getAttribute('aria-valuetext'), { timeout: 9000 }).toBe('N9');
});

test('a link opens the same piece', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await load(page, "FINDER'S DUET");
  await page.getByRole('button', { name: 'BOOKLET', exact: true }).click();
  await page.getByRole('button', { name: 'COPY LINK' }).click();
  await expect(page.locator('.toast')).toContainText('Link copied');
  const url = await page.evaluate(() => navigator.clipboard.readText());
  await page.evaluate(() => localStorage.clear());
  await page.goto('about:blank');
  await page.goto(url);
  await expect(page.locator('.piece')).toHaveText("FINDER'S DUET");
  await expect(slide(page, 'Interval B')).toHaveAttribute('aria-valuetext', 'B9');
  expect(new URL(page.url()).hash).toBe('');
});

test('saves, forgets, and survives a reload', async ({ page }) => {
  await load(page, 'BIRDS');
  await page.getByRole('button', { name: 'BOOKLET', exact: true }).click();
  await page.getByRole('textbox', { name: 'Name of this piece' }).fill('my birds');
  await page.getByRole('button', { name: 'SAVE', exact: true }).click();
  await page.reload();
  await expect(page.locator('.piece')).toHaveText('MY BIRDS');
  await page.getByRole('button', { name: 'BOOKLET', exact: true }).click();
  await page.getByRole('button', { name: 'Forget MY BIRDS' }).click();
  await expect(page.getByRole('button', { name: 'MY BIRDS', exact: true })).toHaveCount(0);
  await page.locator('input[type=file]').setInputFiles({ name: 'x.json', mimeType: 'application/json', buffer: Buffer.from('nope') });
  await expect(page.locator('.toast')).toContainText('not JSON');
});

test('exported sound has the printed notes at the printed pitches', async ({ page }) => {
  await load(page, 'SCALE');
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'EXPORT', exact: true }).click();
  await page.getByRole('spinbutton', { name: 'Beats' }).fill('16');
  const wait = page.waitForEvent('download');
  await page.getByRole('button', { name: 'WAV', exact: true }).click();
  const file = await wait;
  expect(file.suggestedFilename()).toMatch(/scale\.wav$/i);
  const b = readFileSync(await file.path());
  const rate = b.readUInt32LE(24);
  const left = Float32Array.from({ length: (b.length - 44) / 4 }, (_, i) => b.readInt16LE(44 + i * 4) / 32768);
  expect(Math.max(...left.slice(0, rate))).toBeLessThan(0.99);
  // Rising zero crossings in the middle of each beat give its frequency.
  const beatFrames = (rate * 60) / 300;
  const hz = Array.from({ length: 16 }, (_, k) => {
    const a = Math.floor((k + 0.2) * beatFrames);
    const z = Math.floor((k + 0.9) * beatFrames);
    const ups: number[] = [];
    for (let i = a; i < z; i++) if (left[i - 1]! <= 0 && left[i]! > 0) ups.push(i - left[i]! / (left[i]! - left[i - 1]!));
    return (rate * (ups.length - 1)) / (ups.at(-1)! - ups[0]!);
  });
  [232, 207, 184, 174, 155, 138, 123, 116].forEach((d, i) => {
    expect(Math.abs(1200 * Math.log2(hz[i]! / hz[0]! / (232 / d)))).toBeLessThan(4);
    expect(Math.abs(1200 * Math.log2(hz[i + 8]! / hz[i]!))).toBeLessThan(4);
  });
});

test('stems, and a MIDI file', async ({ page }) => {
  await page.getByRole('button', { name: 'EXPORT', exact: true }).click();
  await page.getByRole('spinbutton', { name: 'Beats' }).fill('16');
  let wait = page.waitForEvent('download');
  await page.getByRole('button', { name: 'WAV, EACH MUSE' }).click();
  const zip = readFileSync(await (await wait).path()).toString('latin1');
  for (const n of ['_mix.wav', '_muse 1.wav', '_muse 2.wav', '_muse 3.wav']) expect(zip.includes(n), n).toBe(true);
  expect(zip.includes('_muse 4.wav')).toBe(false);
  wait = page.waitForEvent('download');
  await page.getByRole('button', { name: 'MIDI FILE' }).click();
  expect(readFileSync(await (await wait).path()).toString('latin1').slice(0, 4)).toBe('MThd');
});

test('MIDI: notes and clock go out, a knob is learned, and an outside clock leads', async ({ page }) => {
  await page.getByRole('button', { name: 'MIDI', exact: true }).click();
  await page.getByRole('button', { name: 'OPEN MIDI' }).click();
  await page.getByRole('combobox', { name: 'MIDI output' }).selectOption({ label: 'Synth' });
  await page.getByLabel('Send clock, start and stop').check();
  await page.getByRole('combobox', { name: 'What to control' }).selectOption({ label: 'SLIDE A' });
  await page.getByRole('button', { name: 'LEARN' }).click();
  await page.evaluate(() => (window as never as { midiIn: (p: string, d: number[]) => void }).midiIn('in', [0xb0, 21, 127]));
  await expect(slide(page, 'Interval A')).toHaveAttribute('aria-valuetext', 'N16');
  await page.keyboard.press('s');
  await expect.poll(() => beat(page)).toBeGreaterThan(8);
  await page.keyboard.press('Escape');
  const all = await sent(page);
  const kinds = new Set(all.map((m) => (m.data[0]! >= 0xf0 ? m.data[0]! : m.data[0]! & 0xf0)));
  for (const k of [0x90, 0x80, 0xf8, 0xfa, 0xfc]) expect(kinds.has(k), k.toString(16)).toBe(true);
  // Everything that went on has come off.
  const held = new Map<string, number>();
  for (const m of [...all].sort((a, b) => a.time - b.time)) {
    const k = `${m.data[0]! & 15}.${m.data[1]}`;
    if ((m.data[0]! & 0xf0) === 0x90) held.set(k, 1);
    if ((m.data[0]! & 0xf0) === 0x80) held.delete(k);
  }
  expect([...held.keys()]).toEqual([]);

  await page.getByRole('button', { name: 'Close MIDI' }).click();
  await page.getByRole('button', { name: 'External clock' }).click();
  await page.keyboard.press('s');
  await expect(page.locator('.saying')).toHaveText('WAITING FOR A MIDI CLOCK');
  await page.evaluate(() => {
    const send = (d: number[]) => (window as never as { midiIn: (p: string, d: number[]) => void }).midiIn('in', d);
    send([0xfa]);
    setInterval(() => send([0xf8]), 20);
  });
  await expect.poll(() => beat(page)).toBeGreaterThan(5);
});

test('a Launchpad is the panel', async ({ page }) => {
  await page.getByRole('button', { name: 'MIDI', exact: true }).click();
  await page.getByRole('button', { name: 'CONNECT', exact: true }).click();
  await expect(page.getByText('Launchpad Mini MK3 connected', { exact: false })).toBeVisible();
  const lit = (await sent(page)).filter((m) => m.port === 'lp-out');
  expect(lit.length).toBeGreaterThan(1);
  const press = (n: number, cc = false) => page.evaluate(([k, c]) => {
    const f = (window as never as { midiIn: (p: string, d: number[]) => void }).midiIn;
    f('lp-in', [c ? 0xb0 : 0x90, k as number, 127]);
    f('lp-in', [c ? 0xb0 : 0x90, k as number, 0]);
  }, [n, cc] as const);
  await press(61); // first column, third row down: C½
  await expect(slide(page, 'Interval A')).toHaveAttribute('aria-valuetext', 'C½');
  await press(92, true); // down eight rows
  await press(81);
  await expect(slide(page, 'Interval A')).toHaveAttribute('aria-valuetext', 'C6');
});

for (const [w, h] of [[390, 844], [768, 1024], [1024, 768], [1440, 900], [2200, 1200]] as const) {
  test(`fits ${w} × ${h}`, async ({ page }) => {
    await page.setViewportSize({ width: w, height: h });
    await page.waitForTimeout(200);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
    await page.getByRole('button', { name: 'HOW IT WORKS' }).click();
    const box = (await page.getByRole('dialog', { name: 'HOW IT WORKS' }).boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(w);
  });
}
