// The fonts that most Word files use, under the names they have there: free ones with letters of the same width, so that lines end where they end in Word.
const files = { 'Times New Roman': 'tinos', Calibri: 'carlito', 'Calibri Light': 'carlito', Arial: 'arimo', Cambria: 'caladea', 'Courier New': 'cousine' };
const usual = 'U+0-FF,U+131,U+152-153,U+2BB-2BC,U+2C6,U+2DA,U+2DC,U+304,U+308,U+329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD', more = 'U+100-130,U+132-151,U+154-24F,U+1E00-1EFF,U+20A0-20AB,U+20AD-20C0,U+2113';

for (const [name, file] of Object.entries(files)) for (const weight of ['400', '700']) for (const slant of ['', 'i']) for (const [part, range] of [['', usual], ['-ext', more]])
  document.fonts.add(new FontFace(name, `url(fonts/${file}${part}-${weight}${slant}.woff2)`, { weight, style: slant ? 'italic' : 'normal', unicodeRange: range }));

/** The names of fonts that can be chosen for text. */
export const names = Object.keys(files);

/** Waits until the fonts of all text on the page are there: before that it cannot be measured. */
export async function ready(element) {
  element.getBoundingClientRect();                                              // the browser asks for a font when it puts text in its place
  if (document.fonts.status === 'loading') await document.fonts.ready;
}

/** Takes in a font of the user, such as one for old Hindi texts, and tells its name; undefined when the file is none. */
export async function add(bytes) {
  const name = nameOf(bytes);
  if (!name) return;
  document.fonts.add(await new FontFace(name, bytes).load());
  return name;
}

/** The name of a font: the first of the family names in its table of names. */
function nameOf(bytes) {
  const d = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (d.byteLength < 12 || ![0x00010000, 0x4F54544F, 0x74727565].includes(d.getUint32(0))) return;
  for (let i = 0; i < d.getUint16(4); i++) {
    const at = 12 + 16 * i;
    if (d.getUint32(at) !== 0x6E616D65) continue;                               // name
    const table = d.getUint32(at + 8), text = table + d.getUint16(table + 4);
    for (let n = 0; n < d.getUint16(table + 2); n++) {
      const e = table + 6 + 12 * n, wide = d.getUint16(e) !== 1, from = text + d.getUint16(e + 10), length = d.getUint16(e + 8);
      if (d.getUint16(e + 6) === 1) return new TextDecoder(wide ? 'utf-16be' : 'latin1').decode(bytes.subarray(from, from + length));
    }
  }
}
