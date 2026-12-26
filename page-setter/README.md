# Page Setter

A Word-like page editor in one HTML file. Paste raw text and it is laid out on standard pages.

Open `index.html` in a browser. There is nothing to install, no server, and the document stays in your browser.

- Paste from Word, Google Docs, ChatGPT, web pages, Markdown or plain text. Source fonts and colours are dropped; headings, lists, tables, bold/italic and links are kept or detected.
- Text flows across A4, Letter or Legal pages: long paragraphs and tables split, headings stay with their text, table headers repeat.
- Page setup: format presets, margins, font, size, spacing, header text, page numbers.
- Download as `.docx`, or print / save as PDF.

Pictures inside text copied from Word do not reach the browser; add them with the Image button.

Tests (Playwright with Chromium): `node page-setter/tests/run.js`
