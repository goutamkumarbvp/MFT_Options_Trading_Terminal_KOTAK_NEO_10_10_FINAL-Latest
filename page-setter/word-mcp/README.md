# Page Setter ko Microsoft Word se jodna (Windows)

Yeh Page Setter ka standard seedha Word me lagata hai: charon margin 1 inch, har paragraph ke baad 8 pt, har line me 1.5 spacing.

Zaroorat: Windows, computer par install kiya hua Microsoft Word (browser wala Word nahi), aur internet sirf pehli baar.

## Char files

| File (double-click) | Kya karti hai | Claude chahiye? |
|---|---|---|
| `3-auto-set-on-paste.cmd` | Chalu rehti hai. Word me kuch paste karte hi poora document set ho jata hai. | Nahi |
| `2-set-open-word-document.cmd` | Word me jo document khula hai use abhi ek baar set karti hai. | Nahi |
| `4-manual-margin.cmd` | Top, Bottom, Left, Right margin cm me poochhti hai aur yaad rakhti hai. | Nahi |
| `1-install-claude-desktop.cmd` | MCP se Claude Desktop ko jodti hai. Phir Claude Desktop ko Quit karke dobara kholein. | Haan |

MCP jodne ke baad Claude se kahein:

- "Word me khula document set karo"
- "C:\Users\...\report.docx set karo"
- "Khule document me left margin 4 cm aur right 2 cm karo"
- "Margin hamesha top 3, bottom 1.5, left 4, right 2 cm rakho"
- "Paragraph gap hamesha 10 pt rakho"

## Kya badalta hai, kya nahi

- Badalta hai: paper (A4), margins, font, size, line spacing, paragraph gap, indent, alignment, table aur image ki chaudai. Khali paragraphs hat jate hain. "1. Introduction" jaisi lines heading ban jati hain. Footer khali ho to page number lagta hai.
- Heading ka rang kaala ho jata hai. Baaki text ka rang, shabd, comments aur footnotes ko nahi chheda jata.
- Khule document me **Ctrl+Z ek baar** dabane se sab wapas. File apne aap save nahi hoti.
- Band file ka original nahi badalta: nayi file `... - Page Set.docx` banti hai.
- Auto mode poore document ko set karta hai, sirf paste kiye hisse ko nahi. Sirf kholne ya type karne se kuch nahi badalta.

## Manual margin

`4-manual-margin.cmd` chalayein, charon margin cm me likhein, aur chahein to khula document usi waqt set karein. Yeh margin file 2, file 3 (chalu ho tab bhi) aur Claude, teeno me lagta hai. Wapas barabar karne ke liye charon me 2.54 likhein. Page Setter app ka margin alag hai: wahan badalne se yahan nahi badalta.

Pehle se `1-install-claude-desktop.cmd` chala chuke hain to nayi download ke baad use ek baar phir chalayein.

Standard badalne ke liye Claude se kahein, ya `%LOCALAPPDATA%\PageSetter\standard.json` badlein, jaise `{"paragraph_gap_pt": 10, "line_spacing": 1.15}`.

`page_setter_word.py` ka test: `uv run --with pytest --with mcp==2.4.1 --with python-docx==1.2.0 pytest page-setter/word-mcp`
