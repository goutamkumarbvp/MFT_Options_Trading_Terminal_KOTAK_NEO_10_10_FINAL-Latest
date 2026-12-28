// Turns a regular expression of .NET into one of JavaScript that finds the same.
const WORD = '\\p{L}\\p{Mn}\\p{Nd}\\p{Pc}', EDGE = WORD + '\\u200C\\u200D';     // \w, and what \b counts as part of a word

const both = (c) => { const a = c.toLowerCase(), b = c.toUpperCase(); return a !== b && a.length === 1 && b.length === 1 ? a + b : ''; };

/**
 * Returns [source, flags, numbers]: numbers[n] is the group that .NET calls n. There the groups without a name are counted first;
 * and a name that comes twice gets a figure behind it: text, text2. With bare, \w, \d and \b stay as they are.
 */
export function pattern(net, options = '', bare = false) {
  const any = options.includes('IgnoreCase'), lines = options.includes('Multiline');
  const partly = any && net.includes('(?-i:');                                  // capital letters count in a part: there the rest is written in both cases
  const numbers = [0], names = {}, deep = [];
  let out = '', i = 0, groups = 0, exact = !any, sticky = false;

  const letter = (c) => partly && !exact && both(c) ? '[' + both(c) + ']' : c;

  /** One sign with its backslash: what it is in JavaScript, inside or outside of [ ]. */
  function escape(inside) {
    const c = net[i + 1];
    i += 2;
    if (bare && 'wdb'.includes(c)) return '\\' + c;
    if (c === 'w') return inside ? WORD : '[' + WORD + ']';
    if (c === 'W' && !inside) return '[^' + WORD + ']';
    if (c === 'd') return '\\p{Nd}';
    if (c === 'b' && !inside) return `(?:(?<=[${EDGE}])(?![${EDGE}])|(?<![${EDGE}])(?=[${EDGE}]))`;
    if (c === 'p' || c === 'P') { const z = net.indexOf('}', i); const s = '\\' + c + net.slice(i, z + 1); i = z + 1; return s; }
    if (c === 'u') { i += 4; return '\\u' + net.slice(i - 4, i); }
    if (/[1-9]/.test(c) && !inside) return '\\' + numbers[+c] + '(?:)';
    if (c === 'G') { sticky = true; return ''; }
    if (/[sSnrtvf]/.test(c)) return '\\' + c;
    if (/[a-zA-Z0-9]/.test(c)) throw new Error('\\' + c + ' in ' + net);
    return /[\^$\\.*+?()[\]{}|/]/.test(c) || inside && c === '-' ? '\\' + c : c;
  }

  function set() {
    const not = net[++i] === '^' ? net[i++] : '';
    let s = '', but = '', more = '';                                            // but: what [^\W...] leaves out of the letters
    const one = () => net[i] === '\\' ? escape(true) : /[[\](){}|/^-]/.test(net[i]) ? '\\' + net[i++] : net[i++];
    if (not && net.startsWith('\\W', i)) {
      for (i += 2; net[i] !== ']';) but += one();
      i++;
      return `(?:(?![${but}])[${WORD}])`;
    }
    while (net[i] !== ']') {
      if (!not && net.startsWith('\\W', i)) { more = '[^' + WORD + ']|'; i += 2; continue; }
      const a = one();
      if (net[i] === '-' && net[i + 1] !== ']' && !/^\\[ps]|\\p{Pc}$/.test(a)) {
        i++;
        const b = one();
        s += a + '-' + b;
        if (partly && !exact && both(a) && both(b)) s += both(a)[0] === a ? a.toUpperCase() + '-' + b.toUpperCase() : a.toLowerCase() + '-' + b.toLowerCase();
      } else s += partly && !exact && both(a) || a;
    }
    i++;
    return more ? `(?:${more}[${s}])` : '[' + not + s + ']';
  }

  while (i < net.length) {
    const c = net[i];
    if (c === '\\') out += escape(false);
    else if (c === '[') out += set();
    else if (c === '(') {
      deep.push(exact);
      if (net.startsWith('(?-i:', i)) { exact = true; out += '(?:'; i += 5; continue; }
      const name = /^\(\?<([a-zA-Z]\w*)>/.exec(net.slice(i, i + 20));
      if (name) {
        groups++; names[name[1]] = (names[name[1]] ?? 0) + 1;
        out += '(?<' + name[1] + (names[name[1]] > 1 ? names[name[1]] : '') + '>'; i += name[0].length; continue;
      }
      if (net[i + 1] !== '?') { numbers.push(++groups); out += '('; i++; continue; }
      const head = /^\(\?(?::|=|!|<=|<!)/.exec(net.slice(i, i + 4));
      if (!head) throw new Error(net.slice(i, i + 9) + ' in ' + net);
      out += head[0]; i += head[0].length;
    } else if (c === ')') { exact = deep.pop(); out += c; i++; }
    else if (c === '.') { out += '[^\\n]'; i++; }
    else if (c === '$') { out += lines ? '(?=\\n|$)' : '(?=\\n?$)'; i++; }       // .NET stops before a line end at the end, too
    else if (c === '^' && lines) { out += '(?<=^|\\n)'; i++; }
    else if (c === '{' && !/^\{\d+(,\d*)?\}/.test(net.slice(i))) { out += '\\{'; i++; }
    else if (c === '{') { const z = net.indexOf('}', i) + 1; out += net.slice(i, z); i = z; }
    else if (c === '}' || c === ']' || c === '/') { out += '\\' + c; i++; }
    else { out += letter(c); i++; }
  }
  const flags = 'u' + (any && !partly ? 'i' : '') + (sticky ? 'y' : '');
  new RegExp(out, flags);                                                       // it must be one
  return [out, flags, numbers];
}
