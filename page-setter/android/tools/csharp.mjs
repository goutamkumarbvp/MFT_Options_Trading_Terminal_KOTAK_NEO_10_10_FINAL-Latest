// Reads the word lists and patterns out of the C# sources of Page Setter for Windows, so that both programs know the same words and rules.
import { readFileSync } from 'node:fs';

/** The pieces of a C# text: strings with their value, names, and single signs. Comments and white space are left out. */
function pieces(s) {
  const all = [];
  for (let i = 0; i < s.length;) {
    if (/\s/.test(s[i])) { i++; continue; }
    if (s.startsWith('//', i)) { i = s.indexOf('\n', i); if (i < 0) break; continue; }
    if (s.startsWith('/*', i)) { i = s.indexOf('*/', i) + 2; continue; }
    const verbatim = s.startsWith('@"', i);
    if (verbatim || s[i] === '"') {
      let v = '';
      for (i += verbatim ? 2 : 1; ; i++) {
        if (s[i] === '"') { if (verbatim && s[i + 1] === '"') { v += '"'; i++; continue; } i++; break; }
        if (s[i] !== '\\' || verbatim) { v += s[i]; continue; }
        const c = s[++i];
        if (c === 'u') { v += String.fromCharCode(parseInt(s.substr(i + 1, 4), 16)); i += 4; }
        else v += { n: '\n', r: '\r', t: '\t', v: '\v', f: '\f', a: '\x07', 0: '\0' }[c] ?? c;
      }
      all.push({ text: v });
      continue;
    }
    if (s[i] === "'") { const m = /^'(?:\\u[0-9a-fA-F]{4}|\\.|[^\\])'/.exec(s.slice(i)); all.push({ sign: m[0] }); i += m[0].length; continue; }
    const name = /^[A-Za-z_][\w.]*/.exec(s.slice(i, i + 80));
    if (name) { all.push({ name: name[0] }); i += name[0].length; } else all.push({ sign: s[i++] });
  }
  return all;
}

/** The constants in a file, by name. A value is a text, { regex, options, words } or a list of texts. */
export function constants(file) {
  const p = pieces(readFileSync(file, 'utf8')), own = {};
  let i = 0;
  const is = (sign) => p[i]?.sign === sign, named = (...n) => n.every((x, k) => p[i + k]?.name === x);

  function text() {                                                             // "a" + b + "c"
    let v = '';
    for (; ;) {
      const t = p[i++];
      if (t.text !== undefined) v += t.text;
      else if (t.name && typeof own[t.name] === 'string') v += own[t.name];
      else return null;
      if (!is('+')) return v;
      i++;
    }
  }

  function list() { const all = []; for (i++; !is(')'); i += is(',') ? 1 : 0) { const t = text(); if (t === null) return null; all.push(t); } i++; return all; }

  function value() {
    if (named('new', 'Regex')) {
      i += 3;
      const regex = text();
      let options = '';
      for (let deep = 0; deep || !is(')'); i++) { deep += is('(') - is(')'); options += p[i].name ?? p[i].sign; }
      i++;
      if (/\bI\b/.test(options)) options += 'IgnoreCase';                       // short for it in Letter.cs
      return regex === null ? null : { regex, options };
    }
    if (named('Words')) { const t = (i++, list()); return t && { regex: t[0], options: 'IgnoreCase', words: true }; }
    if (named('Set') || named('Signs')) { const t = (i++, list()); return t && t[0]; }
    if (named('Table')) { i++; return list(); }
    if (p[i].text === undefined && !p[i].name) return null;
    const t = text();
    if (t === null || !is('.') && !p[i]?.name?.startsWith('.')) return t;
    while (p[i] && !is(')')) i++;                                               // .Split(' ')
    i++;
    return t.split(' ');
  }

  while (i < p.length) {
    const declares = named('const', 'string') ? 2 : named('static', 'readonly') ? 3 : 0;
    if (!declares) { i++; continue; }
    i += declares;
    while (is('[') || is(']') || is('<') || is(',') || is('>') || p[i]?.name === 'string' || p[i]?.name === 'bool') i++;        // the rest of the type
    while (p[i]?.name && p[i + 1]?.sign === '=') {
      const name = p[i].name, from = i += 2, v = value();
      if (v === null) { i = from; break; }
      own[name] = v;
      if (!is(',')) break;
      i++;
    }
  }
  return own;
}
