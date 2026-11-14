/**
 * Paint SVG with a headless Chrome and keep the result: WebP files for scenes, pixels for whoever has to read them.
 * Chrome is what the maps are drawn for, filters and blends included. The SVG is painted as an <img>, the way a browser
 * takes a file; sprites go through an inline SVG, because only there the page can measure them.
 *
 * Chrome comes from CHROME_PATH or the default Windows install.
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import zlib from 'node:zlib';

const CHROME = process.env.CHROME_PATH ?? 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const SPRITE_VIEWPORT = 1400;
const sleep = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });

/** An 8-bit, non-interlaced PNG as `{ width, height, channels, data }`. */
function decodePng(buffer) {
  let pos = 8;
  let [width, height, channels] = [0, 0, 0];
  const chunks = [];
  while (pos < buffer.length) {
    const length = buffer.readUInt32BE(pos);
    const type = buffer.toString('ascii', pos + 4, pos + 8);
    const body = buffer.subarray(pos + 8, pos + 8 + length);
    if (type === 'IHDR') [width, height, channels] = [body.readUInt32BE(0), body.readUInt32BE(4), { 2: 3, 6: 4 }[body[9]]];
    if (type === 'IDAT') chunks.push(body);
    pos += 12 + length;
  }
  const raw = zlib.inflateSync(Buffer.concat(chunks));
  const stride = width * channels;
  const data = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)];
    const [from, to] = [y * (stride + 1) + 1, y * stride];
    for (let i = 0; i < stride; i++) {
      const left = i >= channels ? data[to + i - channels] : 0;
      const up = y ? data[to + i - stride] : 0;
      const corner = y && i >= channels ? data[to + i - stride - channels] : 0;
      let add = 0;
      if (filter === 1) add = left;
      else if (filter === 2) add = up;
      else if (filter === 3) add = (left + up) >> 1;
      else if (filter === 4) {
        const p = left + up - corner;
        const [pa, pb, pc] = [Math.abs(p - left), Math.abs(p - up), Math.abs(p - corner)];
        add = pa <= pb && pa <= pc ? left : pb <= pc ? up : corner;
      }
      data[to + i] = (raw[from + i] + add) & 255;
    }
  }
  return { width, height, channels, data };
}

/**
 * Start Chrome for a map of `width` × `height` px.
 * @returns {Promise<{ file: Function, bake: Function, readPixels: Function, bakeSprites: Function, close: Function }>}
 */
export async function openChrome(width, height) {
  const port = 9400 + Math.floor(Math.random() * 400);
  const work = fs.mkdtempSync(path.join(os.tmpdir(), 'map-bake-'));
  const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--hide-scrollbars', `--remote-debugging-port=${port}`, `--user-data-dir=${path.join(work, 'profile')}`, 'about:blank'], { stdio: 'ignore' });

  let target;
  for (let i = 0; i < 60 && !target; i++) {
    await sleep(250);
    try {
      const list = await (await fetch(`http://127.0.0.1:${port}/json`)).json();
      target = list.find((t) => t.type === 'page');
    } catch { /* still starting */ }
  }
  if (!target) throw new Error(`Chrome did not start: ${CHROME}`);

  const socket = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((resolve) => { socket.onopen = resolve; });
  let nextId = 0;
  const pending = new Map();
  socket.onmessage = (event) => {
    const message = JSON.parse(event.data);
    if (pending.has(message.id)) {
      pending.get(message.id)(message);
      pending.delete(message.id);
    }
  };
  const send = (method, params = {}) => new Promise((resolve) => {
    const id = ++nextId;
    pending.set(id, resolve);
    socket.send(JSON.stringify({ id, method, params }));
  });
  await send('Page.enable');
  await send('Emulation.setDefaultBackgroundColorOverride', { color: { r: 0, g: 0, b: 0, a: 0 } });

  const viewport = (w, h) => send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: false });
  const open = async (html) => {
    const page = path.join(work, 'page.html');
    fs.writeFileSync(page, html);
    await send('Page.navigate', { url: pathToFileURL(page).href });
    await sleep(500);
  };
  const paintLayers = async (layers, background) => {
    await viewport(width, height);
    const images = layers.map((file, i) => `<img class="layer" src="${pathToFileURL(file).href}" style="display:block;position:${i ? 'absolute' : 'static'};left:0;top:0">`).join('');
    await open(`<!doctype html><body style="margin:0;background:${background};position:relative">${images}</body>`);
    await send('Runtime.evaluate', { expression: "Promise.all([...document.querySelectorAll('img.layer')].map((i) => i.decode()))", awaitPromise: true });
  };
  const capture = async (options) => {
    const shot = await send('Page.captureScreenshot', options);
    if (!shot.result?.data) throw new Error(`no picture: ${JSON.stringify(shot.error)}`);
    return Buffer.from(shot.result.data, 'base64');
  };

  return {
    /** Save a throwaway SVG for this session, returns its path. */
    file(name, svg) {
      const file = path.join(work, name);
      fs.writeFileSync(file, svg, 'utf8');
      return file;
    },

    /** Stack `layers` (files) over `background` and save a WebP. `clip`: `{ x, y, width, height }`, the part to keep. */
    async bake({ layers, background = 'transparent', out, quality, scale = 1, clip = { x: 0, y: 0, width, height } }) {
      await paintLayers(layers, background);
      fs.writeFileSync(out, await capture({ format: 'webp', quality, clip: { ...clip, scale } }));
      console.log(`${path.basename(out)}: ${(fs.statSync(out).size / 1048576).toFixed(2)} MB`);
    },

    /** Paint `layers` and return their pixels, RGBA. */
    async readPixels({ layers, scale = 1 }) {
      await paintLayers(layers, 'transparent');
      return decodePng(await capture({ format: 'png', clip: { x: 0, y: 0, width, height, scale } }));
    },

    /**
     * Cut each piece of map art out as its own WebP: it keeps the place it was drawn at, so filters work as on the map.
     * @param {{ svg: string, out: string }[]} sprites
     * @param {object} options
     * @param {string} options.defs     everything the art refers to
     * @param {number} options.margin   px round the art's geometry: strokes and soft shadows reach past it
     * @param {number} options.quality
     * @returns {Promise<{ x: number, y: number, width: number, height: number }[]>} where each sprite lies on the map, px
     */
    async bakeSprites(sprites, { defs, margin, quality }) {
      await viewport(SPRITE_VIEWPORT, SPRITE_VIEWPORT);
      await open(`<!doctype html><body style="margin:0;background:transparent"><svg id="sprite" xmlns="http://www.w3.org/2000/svg" width="1" height="1" style="display:block"><defs>${defs}</defs><g id="art"></g></svg></body>`);
      const fit = (svg) => `(() => {
        const [sprite, art] = [document.getElementById('sprite'), document.getElementById('art')];
        art.innerHTML = ${JSON.stringify(svg)};
        const box = art.getBBox();
        const even = (v) => Math.ceil(v / 2) * 2;
        const [x, y] = [Math.floor(box.x - ${margin}), Math.floor(box.y - ${margin})];
        const [width, height] = [even(box.width + ${margin * 2}), even(box.height + ${margin * 2})];
        sprite.setAttribute('viewBox', [x, y, width, height].join(' '));
        sprite.setAttribute('width', width);
        sprite.setAttribute('height', height);
        return { x, y, width, height };
      })()`;
      const places = [];
      for (const { svg, out } of sprites) {
        const answer = await send('Runtime.evaluate', { expression: fit(svg), returnByValue: true });
        const place = answer.result?.result?.value;
        if (!place) throw new Error(`could not measure ${path.basename(out)}: ${JSON.stringify(answer.result?.exceptionDetails ?? answer.error)}`);
        if (Math.max(place.width, place.height) > SPRITE_VIEWPORT) throw new Error(`${path.basename(out)} is larger than the sprite viewport`);
        fs.writeFileSync(out, await capture({ format: 'webp', quality, clip: { x: 0, y: 0, width: place.width, height: place.height, scale: 1 } }));
        places.push(place);
      }
      return places;
    },

    async close() {
      socket.close();
      chrome.kill();
      await sleep(300);
      try { fs.rmSync(work, { recursive: true, force: true }); } catch { /* Chrome may hold it for a moment */ }
    },
  };
}
