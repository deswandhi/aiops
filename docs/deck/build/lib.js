// Shared design system for the Sahabat Ops decks, modelled on the Sahabat DataFlow reference decks.
const path = require('path');
const fs = require('fs');
const pptxgen = require('pptxgenjs');
const React = require('react');
const ReactDOMServer = require('react-dom/server');
const sharp = require('sharp');

const ASSETS = process.env.DECK_ASSETS || path.join(__dirname, '..', 'assets');

const THEME = {
  name: 'Sahabat Ops',
  headFontFace: 'Calibri',
  bodyFontFace: 'Calibri',
  colors: {
    dk1: '0F1E3D', lt1: 'FFFFFF', dk2: '132B57', lt2: 'F2F5FA',
    accent1: 'E6007E', accent2: '0FA89A', accent3: '1F6FFF', accent4: '6D55E9', accent5: 'F5A623', accent6: '18A875',
    hlink: '1F6FFF', folHlink: '6D55E9',
  },
};
const H = { // hex values for options that cannot take scheme colours, and neutrals
  navy: '0F1E3D', navy2: '132B57', navy3: '1C3A6E', magenta: 'E6007E', teal: '0FA89A', blue: '1F6FFF', purple: '6D55E9',
  amber: 'F5A623', green: '18A875', red: 'E5484D', muted: '5B6B86', border: 'E1E7F0', card: 'F5F8FC', ice: 'C9D6EE', white: 'FFFFFF',
  tintMagenta: 'FCE6F2', tintTeal: 'E2F5F3', tintBlue: 'E6EEFF', tintPurple: 'EEEBFC', tintAmber: 'FEF3E0', tintGreen: 'E3F4EE',
};
const ACCENTS = {
  magenta: [H.magenta, H.tintMagenta], teal: [H.teal, H.tintTeal], blue: [H.blue, H.tintBlue],
  purple: [H.purple, H.tintPurple], amber: [H.amber, H.tintAmber], green: [H.green, H.tintGreen],
};
const W = 13.333, HT = 7.5, MX = 0.6;
const FOOTER = 'Sahabat Ops  ·  Indosat Business';

// ---------- icons ----------
const iconCache = {};
async function icon(name, color, size = 256) {
  const key = name + color;
  if (iconCache[key]) return iconCache[key];
  const lu = require('react-icons/lu');
  const Comp = lu[name];
  if (!Comp) throw new Error('unknown icon ' + name);
  const svg = ReactDOMServer.renderToStaticMarkup(React.createElement(Comp, { color: '#' + color, size: String(size) }));
  const buf = await sharp(Buffer.from(svg)).resize(size, size).png().toBuffer();
  return (iconCache[key] = 'image/png;base64,' + buf.toString('base64'));
}

function newDeck(title) {
  const pres = new pptxgen();
  pres.layout = 'LAYOUT_WIDE';
  pres.theme = { headFontFace: THEME.headFontFace, bodyFontFace: THEME.bodyFontFace };
  pres.author = 'Indosat Business';
  pres.company = 'Indosat Business';
  pres.title = title;
  const C = pres.SchemeColor;
  const footer = (color) => [
    { text: { text: FOOTER, options: { x: MX, y: 7.0, w: 6, h: 0.3, fontSize: 9, color, margin: 0 } } },
  ];
  const num = (color) => ({ x: 12.2, y: 6.98, w: 0.55, h: 0.3, fontSize: 9, color, align: 'right' });
  const titlePh = (color) => ({ placeholder: { options: { name: 'title', type: 'title', x: MX, y: 0.78, w: W - 2 * MX, h: 0.75, fontSize: 30, bold: true, color, valign: 'top', align: 'left', margin: 0 }, text: '' } });
  const kickerPh = (color) => ({ placeholder: { options: { name: 'kicker', type: 'body', x: MX, y: 0.42, w: 9, h: 0.3, fontSize: 11, bold: true, color, charSpacing: 3, margin: 0, valign: 'top' }, text: '' } });

  pres.defineSlideMaster({ title: 'CONTENT_LIGHT', background: { color: H.white },
    objects: [kickerPh(H.blue), titlePh(H.navy), ...footer(H.muted)], slideNumber: num(H.muted) });
  pres.defineSlideMaster({ title: 'CONTENT_DARK', background: { color: H.navy2 },
    objects: [kickerPh('7FD8CF'), titlePh(H.white), ...footer('A9B8D6')], slideNumber: num('A9B8D6') });
  pres.defineSlideMaster({ title: 'SECTION', background: { color: H.navy2 },
    objects: [
      { placeholder: { options: { name: 'title', type: 'title', x: MX, y: 2.9, w: 10, h: 0.9, fontSize: 36, bold: true, color: H.white, margin: 0, valign: 'bottom', align: 'left' }, text: '' } },
      { placeholder: { options: { name: 'body', type: 'body', x: MX, y: 3.95, w: 9.5, h: 0.8, fontSize: 16, color: 'C9D6EE', margin: 0, valign: 'top', align: 'left' }, text: '' } },
      ...footer('A9B8D6')], slideNumber: num('A9B8D6') });
  pres.defineSlideMaster({ title: 'COVER', background: { color: H.navy2 }, objects: [] });
  return { pres, C };
}

function addSlide(pres, master, section, kicker, title) {
  const s = pres.addSlide({ masterName: master, sectionTitle: section });
  if (kicker) s.addText(kicker.toUpperCase(), { placeholder: 'kicker' });
  if (title) s.addText(title, { placeholder: 'title' });
  return s;
}
function section(pres, sectionName, title, body, notes) {
  pres.addSection({ title: sectionName });
  const s = pres.addSlide({ masterName: 'SECTION', sectionTitle: sectionName });
  s.addText(title, { placeholder: 'title' });
  s.addText(body, { placeholder: 'body' });
  if (notes) s.addNotes(notes);
  return s;
}

// ---------- primitives ----------
const shadow = () => ({ type: 'outer', color: '0F1E3D', opacity: 0.14, blur: 10, offset: 3, angle: 90 });

function text(s, str, o) { s.addText(str, Object.assign({ isTextBox: true, margin: 0, valign: 'top', fontSize: 14, color: H.navy }, o)); }

function card(s, x, y, w, h, o = {}) {
  s.addShape('roundRect', { x, y, w, h, rectRadius: o.r ?? 0.08, fill: { color: o.fill || H.card },
    line: { color: o.line || H.border, width: o.lineW ?? 0.75 }, shadow: o.shadow ? shadow() : undefined, objectName: o.name });
}

// Screenshot in a browser frame. Image aspect 2400x1368.
const SHOT_AR = 2400 / 1368;
function frame(s, img, x, y, w, label, o = {}) {
  const bar = 0.3, ih = (o.ih) || w / SHOT_AR, h = ih + bar;
  s.addShape('roundRect', { x: x - 0.04, y: y - 0.04, w: w + 0.08, h: h + 0.08, rectRadius: 0.1, fill: { color: o.dark ? H.navy3 : 'EEF2F8' },
    line: { color: o.dark ? '2C4A80' : H.border, width: 0.75 }, shadow: shadow(), objectName: 'Browser frame' });
  ['FF5F57', 'FEBC2E', '28C840'].forEach((c, i) => s.addShape('ellipse', { x: x + 0.14 + i * 0.17, y: y + 0.09, w: 0.11, h: 0.11, fill: { color: c }, line: { color: c, width: 0 } }));
  text(s, label, { x: x + 0.8, y: y + 0.04, w: w - 1.6, h: 0.22, fontSize: 9, color: o.dark ? 'A9B8D6' : H.muted, align: 'center', valign: 'middle' });
  const src = path.join(ASSETS, img);
  s.addImage({ path: src, x, y: y + bar, w, h: ih, altText: o.alt || label });
  return h;
}

// Crop a region (fractions of the source image) and place it.
function shotRegion(s, img, x, y, w, h, region, label, o = {}) {
  // region: {l,t,r,b} fractions of the 2400x1368 capture
  const bar = 0.3;
  s.addShape('roundRect', { x: x - 0.04, y: y - 0.04, w: w + 0.08, h: h + bar + 0.08, rectRadius: 0.1, fill: { color: o.dark ? H.navy3 : 'EEF2F8' },
    line: { color: o.dark ? '2C4A80' : H.border, width: 0.75 }, shadow: shadow(), objectName: 'Browser frame' });
  ['FF5F57', 'FEBC2E', '28C840'].forEach((c, i) => s.addShape('ellipse', { x: x + 0.14 + i * 0.17, y: y + 0.09, w: 0.11, h: 0.11, fill: { color: c }, line: { color: c, width: 0 } }));
  text(s, label, { x: x + 0.8, y: y + 0.04, w: w - 1.6, h: 0.22, fontSize: 9, color: o.dark ? 'A9B8D6' : H.muted, align: 'center', valign: 'middle' });
  const fullW = w / (region.r - region.l);
  const fullH = fullW / SHOT_AR;
  s.addImage({ path: path.join(ASSETS, img), x, y: y + bar, w: fullW, h: fullH,
    sizing: { type: 'crop', x: region.l * fullW, y: region.t * fullH, w, h }, altText: o.alt || label });
  return h + bar;
}

async function iconCircle(s, name, accent, x, y, d = 0.5) {
  const [c, tint] = ACCENTS[accent];
  s.addShape('ellipse', { x, y, w: d, h: d, fill: { color: tint }, line: { color: tint, width: 0 } });
  const p = d * 0.25;
  s.addImage({ data: await icon(name, c), x: x + p, y: y + p, w: d - 2 * p, h: d - 2 * p, altText: '' });
}

// Icon row: circle + bold title + description
async function iconRow(s, x, y, w, ic, accent, title, desc, o = {}) {
  const d = o.d || 0.5;
  await iconCircle(s, ic, accent, x, y, d);
  text(s, [
    { text: title, options: { bold: true, fontSize: o.tSize || 15, color: o.dark ? H.white : H.navy, breakLine: true } },
    { text: desc, options: { fontSize: o.dSize || 13, color: o.dark ? 'C9D6EE' : H.muted } },
  ], { x: x + d + 0.2, y: y - 0.02, w: w - d - 0.2, h: o.h || 0.9, paraSpaceAfter: 2 });
}

function chip(s, x, y, w, label, o = {}) {
  s.addShape('roundRect', { x, y, w, h: 0.34, rectRadius: 0.17, fill: { color: o.fill || '1C3A6E' }, line: { color: o.line || '2C5BA8', width: 0.75 } });
  text(s, label, { x, y, w, h: 0.34, fontSize: 11, bold: true, color: o.color || '7FD8CF', align: 'center', valign: 'middle' });
}

function numBadge(s, n, x, y, accent = 'blue', d = 0.4) {
  const [c] = ACCENTS[accent];
  s.addShape('ellipse', { x, y, w: d, h: d, fill: { color: c }, line: { color: c, width: 0 } });
  text(s, String(n), { x, y, w: d, h: d, fontSize: 13, bold: true, color: H.white, align: 'center', valign: 'middle' });
}

function table(s, rows, o) {
  const head = rows[0].map(c => ({ text: c, options: { bold: true, color: H.white, fill: { color: o.headFill || H.navy2 }, fontSize: o.headSize || 12 } }));
  const body = rows.slice(1).map((r, i) => r.map((c, j) => ({ text: c, options: {
    fontSize: o.fontSize || 12, color: j === 0 && o.boldFirst !== false ? H.navy : '33415C', bold: j === 0 && o.boldFirst !== false,
    fill: { color: i % 2 ? 'F7F9FC' : H.white } } })));
  s.addTable([head, ...body], Object.assign({ border: { type: 'solid', pt: 0.5, color: H.border }, margin: [4, 7, 4, 7], valign: 'middle', autoPage: false }, o.table));
}

function callout(s, x, y, w, h, label, body, o = {}) {
  s.addShape('roundRect', { x, y, w, h, rectRadius: 0.08, fill: { color: o.fill || H.navy2 }, line: { color: o.fill || H.navy2, width: 0 } });
  text(s, [
    { text: label + '  ', options: { bold: true, color: o.labelColor || '7FD8CF' } },
    { text: body, options: { color: o.color || H.white } },
  ], { x: x + 0.25, y, w: w - 0.5, h, fontSize: o.fontSize || 14, valign: 'middle' });
}

function arrow(s, x, y, w, color = H.muted) {
  s.addShape('line', { x, y, w, h: 0, line: { color, width: 1.5, endArrowType: 'triangle' } });
}

function code(s, x, y, w, h, title, lines, o = {}) {
  s.addShape('roundRect', { x, y, w, h, rectRadius: 0.08, fill: { color: H.navy }, line: { color: H.navy, width: 0 } });
  text(s, title.toUpperCase(), { x: x + 0.25, y: y + 0.18, w: w - 0.5, h: 0.25, fontSize: 9, bold: true, color: '7FD8CF', charSpacing: 2 });
  text(s, lines.join('\n'), { x: x + 0.25, y: y + 0.5, w: w - 0.5, h: h - 0.65, fontSize: o.fontSize || 11, color: 'E6ECF7', fontFace: 'Courier New' });
}

async function cover(pres, o) {
  const s = pres.addSlide({ masterName: 'COVER', sectionTitle: o.section });
  s.addShape('roundRect', { x: MX, y: 0.55, w: 2.75, h: 1.05, rectRadius: 0.12, fill: { color: H.white }, line: { color: H.white, width: 0 } });
  s.addImage({ path: path.join(ASSETS, 'sahabat-ops.png'), x: MX + 0.2, y: 0.55 + (1.05 - 2.35 * 328 / 1434) / 2, w: 2.35, h: 2.35 * 328 / 1434, altText: 'Sahabat Ops logo' });
  text(s, o.title, { x: MX, y: 1.95, w: 6.0, h: 1.9, fontSize: 38, bold: true, color: H.white, valign: 'top', fontFace: 'Calibri' });
  text(s, o.sub, { x: MX, y: 4.1, w: 5.9, h: 1.0, fontSize: 16, color: 'C9D6EE' });
  let cx = MX;
  o.chips.forEach(c => { const w = 0.3 + c.length * 0.095; chip(s, cx, 5.2, w, c); cx += w + 0.15; });
  s.addShape('roundRect', { x: MX, y: 5.85, w: 2.1, h: 1.0, rectRadius: 0.12, fill: { color: H.white }, line: { color: H.white, width: 0 } });
  s.addImage({ path: path.join(ASSETS, 'indosat-business.png'), x: MX + 0.2, y: 5.85 + (1.0 - 1.7 * 805 / 2306) / 2, w: 1.7, h: 1.7 * 805 / 2306, altText: 'Indosat Business logo' });
  frame(s, o.shot, 7.05, 1.55, 5.7, o.label, { dark: true, alt: o.alt });
  if (o.notes) s.addNotes(o.notes);
  return s;
}

module.exports = { newDeck, addSlide, section, cover, frame, shotRegion, iconRow, iconCircle, chip, numBadge, table, callout, arrow, code, text, card, icon, THEME, H, ACCENTS, W, HT, MX, SHOT_AR };
