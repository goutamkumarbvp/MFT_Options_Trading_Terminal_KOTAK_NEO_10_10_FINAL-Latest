"""Plays the ChatGPT app: starts "PageSetter.exe mcp" and serves Word, as the prompt says. client.py <prefix> <display> <PageSetter.exe>"""
import asyncio, re, sys
from mcp import ClientSession, StdioServerParameters
from mcp.client.stdio import stdio_client

prefix, display, exe = sys.argv[1:4]
start = StdioServerParameters(command='/usr/lib/wine/wine64', args=[exe, 'mcp'], env=dict(HOME='/root', PATH='/usr/bin:/bin', WINEPREFIX=prefix, WINEDEBUG='-all', DISPLAY=display))

async def main():
    async with stdio_client(start) as (r, w), ClientSession(r, w) as s:
        await s.initialize()
        assert [t.name for t in (await s.list_tools()).tools] == ['next_word_question', 'put_answer_in_word']
        async def call(tool, **a):
            x = await s.call_tool(tool, a); return x.content[0].text
        for question, answer in ('Holi par do line', '# Holi\n\nHoli rangon ka tyohar hai.'), ('doosra sawal', 'Doosra jawab.'):
            text = await call('next_word_question'); assert question in text, text
            print(await call('put_answer_in_word', answer=answer, ticket=re.search(r'ticket (\w+)', text).group(1)))
            await asyncio.sleep(3)                                              # the test looks at the page after each answer
        print(await call('put_answer_in_word', answer='ChatGPT me hi likha gaya.'))
        assert await call('put_answer_in_word', answer=' ') == 'The answer is empty.'

asyncio.run(asyncio.wait_for(main(), 75)); print('client ok')
