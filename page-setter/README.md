# Page Setter

A Word-like page editor in one HTML file. Paste raw text and it is laid out on standard pages.

On Windows, double-click `start-windows.cmd` for its own window, or open `index.html` in any current browser. There is nothing to install, no server, and the document stays in your browser.

- Paste from Word, Google Docs, ChatGPT, web pages, Markdown or plain text. Source fonts and colours are dropped; headings, lists, tables, bold/italic and links are kept or detected.
- Open or drop a `.docx`, `.txt`, `.md` or `.html` file; pictures inside a `.docx` come along.
- One standard for every document: equal margins on all four sides (1 in), one gap between paragraphs (8 pt), one line spacing (1.5). Headings, lists, quotes and tables follow the same gap and spacing, whatever the source had. Only a table of seven or more columns turns the page to landscape. Changing a setting by hand switches Auto off.
- Text flows across A4, Letter or Legal pages: long paragraphs and tables split, headings stay with their text, table headers repeat.
- Page setup: format presets, margins (equal, or typed in cm for each side; they stay on later pastes), font, size, spacing, header text, page numbers.
- Download as `.docx`, or print / save as PDF.

Pictures inside text copied from Word do not reach the browser; open the `.docx` itself instead, or use the Image button.

[Page Setter for Word](word/README.md) is an app for the Windows desktop, with a setup. It does the same live in Microsoft Word, from Word 2007 to Microsoft 365, with templates of the user's own. A small window beside each document asks ChatGPT, Claude, Gemini or another AI, and brings the answers into Word and Excel, also about files; ChatGPT with the user's own Plus or Pro plan (Sign in with ChatGPT), and an AI that runs on the computer itself (Ollama, LM Studio), need no browser and no Copy for that. Tables are filled with data from the files in Google Drive.

[Page Setter for Android](android/README.md) is all of that as an app for phones and tablets, with a Word page and an Excel sheet of its own.

Tests (Playwright with Chromium): `node page-setter/tests/run.js`. `tests/fixture.docx` was made with python-docx.
