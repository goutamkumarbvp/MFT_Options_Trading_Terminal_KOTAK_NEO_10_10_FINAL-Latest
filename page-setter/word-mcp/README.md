# Page Setter ko Microsoft Word se jodna (Windows)

Yeh Page Setter ka standard seedha Word me lagata hai: charon margin 1 inch, har paragraph ke baad 8 pt, har line me 1.5 spacing.

Zaroorat: Windows, computer par install kiya hua Microsoft Word (browser wala Word nahi), aur internet sirf pehli baar.

## ChatGPT + Word + Page Setter

ChatGPT, OpenAI ke apne Word plugin (add-in) se judta hai. Claude Desktop, Codex ya API key nahi chahiye.

**Ek baar:** [Microsoft Marketplace ka ChatGPT page](https://marketplace.microsoft.com/en-us/product/wa200010215) kholein, "Get it now" dabayein, phir Word ke ribbon me ChatGPT kholkar apne ChatGPT account se login karein.

**Roz:**

1. `1-START-word-chatgpt.cmd` par double-click karein. Word khulega. Kaali window khuli rakhein.
2. Word me ChatGPT ka panel kholein aur likhein, jaise "Diwali par 2 page ka nibandh document me likho".
3. ChatGPT ka likhna rukte hi Page Setter poore document ko set kar deta hai.

Sawal ChatGPT ke panel me likhna hota hai. Page par likhi line ka jawab plugin khud nahi deta.

## Files

| File (double-click) | Kya karti hai |
|---|---|
| `1-START-word-chatgpt.cmd` | Word kholti hai aur chalu rehti hai. ChatGPT ke likhne par ya paste karne par poora document set hota hai. |
| `2-set-open-word-document.cmd` | Word me jo document khula hai use abhi ek baar set karti hai. ChatGPT ne sirf thoda text badla ho to yeh chalayein. |
| `3-manual-margin.cmd` | Top, Bottom, Left, Right margin cm me poochhti hai aur yaad rakhti hai. |

## Kya badalta hai, kya nahi

- Badalta hai: paper (A4), margins, font, size, line spacing, paragraph gap, indent, alignment, table aur image ki chaudai. Khali paragraphs hat jate hain. "1. Introduction" jaisi lines heading ban jati hain. Footer khali ho to page number lagta hai.
- Heading ka rang kaala ho jata hai. Baaki text ka rang, shabd, comments aur footnotes ko nahi chheda jata.
- Khule document me **Ctrl+Z ek baar** dabane se sab wapas. File apne aap save nahi hoti.
- Band file ka original nahi badalta: nayi file `... - Page Set.docx` banti hai.
- Auto mode poore document ko set karta hai, sirf naye hisse ko nahi. Sirf kholne ya type karne se kuch nahi badalta.

## Manual margin

`3-manual-margin.cmd` chalayein, charon margin cm me likhein, aur chahein to khula document usi waqt set karein. Yeh margin file 1 (chalu ho tab bhi) aur file 2 me lagta hai. Wapas barabar karne ke liye charon me 2.54 likhein. Page Setter app ka margin alag hai: wahan badalne se yahan nahi badalta.

Baaki standard badalne ke liye `%LOCALAPPDATA%\PageSetter\standard.json` badlein, jaise `{"paragraph_gap_pt": 10, "line_spacing": 1.15}`.

## Developer

MCP server (kisi bhi MCP app ke liye): `uv run page_setter_word.py serve`

Test: `uv run --with pytest --with mcp==2.4.1 --with python-docx==1.2.0 pytest page-setter/word-mcp`
