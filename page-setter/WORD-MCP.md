# Claude ko MCP se Word files ke saath jodna

Page Setter ko Word file kholne ke liye MCP nahi chahiye: **Open file** dabayein ya .docx ko window par chhod dein.
MCP tab kaam aata hai jab aap chahte hain ki **Claude khud** aapke computer ki Word files padhe, banaye ya badle.

    Aap -> Claude Desktop -> Word MCP server (aapke computer par) -> .docx file -> Microsoft Word me kholein

## Tarika 1: computer ki files (Windows)

1. Claude Desktop install karke login karein.
2. PowerShell kholein aur `uv` install karein: `winget install --id=astral-sh.uv -e`. Phir PowerShell band karke dobara kholein.
3. Claude Desktop me Settings > Developer > Edit Config kholein. `claude_desktop_config.json` me yeh jodein (pehle se `mcpServers` ho to sirf `word` wala hissa uske andar rakhein):

   ```json
   {
     "mcpServers": {
       "word": {
         "command": "uvx",
         "args": ["--from", "office-word-mcp-server==1.1.11", "word_mcp_server"],
         "env": { "MCP_TRANSPORT": "stdio" }
       }
     }
   }
   ```

4. Claude Desktop ko poori tarah Quit karke dobara kholein. Tools me `word` dikhna chahiye.
5. Poora path dekar kahein: "C:\Users\...\Documents\report.docx kholkar headings aur table theek karo, aur naye naam se save karo."

Dhyan rakhein:

- `office-word-mcp-server` Microsoft ya Anthropic ka nahi, ek open-source (MIT) project hai. Yeh aapke account ke adhikar se files padh aur badal sakta hai. Pehle copy par try karein.
- Claude jo file padhta hai uska text Claude ko bheja jata hai.
- File Word me khuli ho to pehle band karein, warna save fail ho sakta hai.
- Yeh .docx file par kaam karta hai, khuli hui Word window ko control nahi karta.

## Tarika 2: OneDrive ya SharePoint ki files

claude.ai > Settings > Connectors > Microsoft 365 > Connect. Isse Claude files khoj aur padh sakta hai. Company account me admin ki manzoori lag sakti hai.
