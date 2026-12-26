# Page Setter for Word: Word 2007, Page Setter aur ChatGPT ek saath

- **Word + Page Setter:** Word me kuch bhi likhein ya paste karein, page apne aap set ho jata hai.
- **Word + ChatGPT:** Word me `/gpt aapka sawal` likhkar Enter dabayein. Jawab usi jagah Word me aata hai aur apne aap set hota hai.

Word 2007 aur uske baad ke sabhi Word (Windows) ke liye. API key, Codex ya Claude ki zaroorat nahi. OpenAI ka apna Word plugin Office 2007 me nahi chalta, isliye yeh program hai.

## Ek baar ki setting

1. ZIP file par right-click > **Properties** > neeche **Unblock** par tick (agar dikhe) > OK. Phir right-click > **Extract All**.
2. Extract kiye hue folder me **`RUN-ALL.bat`** par double-click karein. "Windows protected your PC" aaye to **More info > Run anyway**. Page Setter, ChatGPT aur Word teeno ek saath khulte hain.
3. Page Setter ki chhoti window par **"Word se juda hai"** hara dikhega.
4. Browser me khule ChatGPT me apne account se login kar lein.
5. Hamesha juda rakhne ke liye Page Setter ki window me **"Computer ke saath chalu ho"** par tick karein.

Kuch download nahi hota: pehli baar program aapke computer par, Windows ke apne C# compiler se banta hai. Agli baar bhi `RUN-ALL.bat` chala sakte hain, Word aur Page Setter khule hon to dobara nahi khulte. Ya desktop par **Page Setter** icon se sirf Page Setter kholein.

## Likhna aur paste karna

Bas Word me kaam karein.

| Kya | Standard |
|---|---|
| Page | A4, charon margin 2.54 cm (window me badal sakte hain) |
| Paragraph ke beech | 8 pt, har jagah |
| Lines ke beech | 1.5 |
| Text | Times New Roman 12, dono taraf barabar |
| Heading, list, table, photo | Heading apne aap pehchani jati hai, table aur badi photo page ki chaudai me aati hai |
| Neeche | Page number, "Page 1 of 3" (agar footer khali ho) |

- **Naya document** pehle akshar se set rehta hai.
- **Purani file** kholne par kuch nahi badalta. Usme nayi line likhte ya kuch paste karte hi poori file set hoti hai. Pehle uski copy ban jati hai: window me **"Purani copy kholo"**.
- Turant set karna ho to **"Abhi set karo"**.

## ChatGPT se poochna

1. Word me nayi line par likhein: `/gpt Diwali par 2 page ka nibandh likho` aur Enter dabayein.
2. Browser me ChatGPT khulega aur sawal bhara hoga. Agar apne aap na jaye to Enter dabayein.
3. Jawab poora ho jaye to uske neeche **Copy** dabayein. Word apne aap saamne aata hai aur jawab `/gpt` wali line ki jagah set hokar lag jata hai.

Word me pehle se likhi kisi bhi line ko poochne ke liye cursor us line par rakhkar **Ctrl+Alt+G** dabayein. Line waisi hi rehti hai, jawab uske neeche aata hai.

Sawal aapke apne ChatGPT account me jata hai, isliye wahan juda **Google Drive** bhi kaam aa sakta hai, jaise `/gpt Google Drive ki file "Budget" ka saaransh likho`. Word ko Drive se alag se jodna nahi padta.

### Bina Copy dabaye (marzi ho to)

Windows 10 ya 11 par ChatGPT ka Windows app ho to window me **"ChatGPT ke Windows app me"** chunein, ek baar **"App se jodo"** dabayein, app ko poora band karke kholein, phir **"Sunna shuru karo"**. Ab `/gpt` ka jawab bina kuch dabaye Word me aata hai. Yeh raasta ChatGPT app ke Codex wale hisse (MCP) se chalta hai.

## Dhyan rakhein

- Khali lines hat jati hain, taaki gap har jagah barabar rahe. Jahan khali jagah chahiye wahan **Shift+Enter**, naye page ke liye **Ctrl+Enter**.
- Word 2007 me **Ctrl+Z** ek-ek kadam peeche jata hai.
- Kruti Dev jaise purane Hindi font nahi badle jate, warna akshar bigad jate.
- Track Changes chalu ho ya document protected ho, to apne aap kuch nahi badalta.
- Program khud internet par nahi jata. ChatGPT ko sirf aapka sawal jata hai, poora document nahi.

## Dikkat ho to

- **"Word se juda hai" nahi aata:** Word ka koi khula dialog band karein. Word ko "Run as administrator" se na kholein.
- **Jawab Word me nahi aaya:** ChatGPT me jawab ke neeche wala Copy button dabayein. Sawal bhejne ke 20 minute baad intezaar band ho jata hai.
- **Kuch aur:** `%LOCALAPPDATA%\PageSetter\log.txt` bhej dein.
- **Hatana ho to:** "Computer ke saath chalu ho" ka tick hatayein, ghadi ke paas wale icon par right-click > **Band karo**, phir `%LOCALAPPDATA%\PageSetter` folder aur desktop icon delete karein.

## Code

`src/` is the whole program (C# 3, .NET Framework 2.0 or later, late-bound COM). `RUN-ALL.bat` compiles it, then starts it, ChatGPT and Word. Tests: see [tests](tests/README.md).
