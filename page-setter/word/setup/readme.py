"""readme.py <README.txt>: README.md for a user without a viewer of Markdown, to be read in Notepad."""
import os, re, sys

def table(m):
    """A table inside a list: the columns below each other, without the line of dashes."""
    rows = [[c.strip() for c in line.strip().strip('|').split('|')] for line in m[0].strip('\n').split('\n')]
    rows = [r for r in rows if set(''.join(r)) != {'-'}]
    wide = [max(len(r[i]) for r in rows) for i in range(len(rows[0]))]
    return '\n'.join(('   ' + '  '.join(c.ljust(w) for c, w in zip(r, wide))).rstrip() for r in rows) + '\n'

text = open(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'README.md'), encoding='utf-8').read().split('\n## Code')[0]
out, head = [], None
for line in re.sub(r'(?m)(^ +\|.*\n)+', table, text).split('\n'):
    line = re.sub('`([^`]*)`', lambda m: '\u201c' + m[1] + '\u201d' if ' ' in m[1] else m[1], line.replace('**', ''))
    if line.startswith('|'):                                                    # any other table: a line for each row
        cells = [c.strip() for c in line.strip('|').split('|')]
        if head is None: head = cells
        elif not set(line) <= set('|-'): out.append('- ' + cells[0] + ': ' + cells[1] + ''.join(f'\n    {h}: {c}' for h, c in zip(head[2:], cells[2:])))
        continue
    head = None
    m = re.match(r'(#+) (.*)', line)
    if m: line = m[2].upper() + '\n' + '=' * len(m[2]) if len(m[1]) < 3 else m[2] + '\n' + '-' * len(m[2])
    out.append(line)
open(sys.argv[1], 'w', encoding='utf-8-sig', newline='\r\n').write('\n'.join(out).strip() + '\n')
