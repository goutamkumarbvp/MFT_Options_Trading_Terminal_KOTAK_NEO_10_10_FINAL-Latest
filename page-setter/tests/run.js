// node page-setter/tests/run.js [output dir]   (needs Playwright + Chromium)
const {chromium}=require('playwright'),fs=require('fs'),path=require('path'),os=require('os'),assert=require('assert');
const out=process.argv[2]||fs.mkdtempSync(path.join(os.tmpdir(),'page-setter-'));
(async()=>{
  const br=await chromium.launch(),errs=[];let fails=0;
  const open=async(vp={width:1360,height:900})=>{const c=await br.newContext({viewport:vp,acceptDownloads:true}),p=await c.newPage();p.on('pageerror',e=>errs.push(e.message));await p.route(/^https:/,r=>r.abort());await p.goto('file://'+path.resolve(__dirname,'../index.html'));return p};
  const paste=(p,html,text)=>p.evaluate(([h,t])=>{const d=new DataTransfer;if(h)d.setData('text/html',h);d.setData('text/plain',t);doc.focus();doc.dispatchEvent(new ClipboardEvent('paste',{clipboardData:d,bubbles:true,cancelable:true}))},[html,text]);
  const shape=p=>p.evaluate(()=>{const d=document.createElement('div');d.innerHTML=PageSetter.clean();return [...d.children].map(b=>[b.tagName.toLowerCase()+(b.className?'.'+b.className.split(' ')[0]:'')+(b.dataset.list?':'+b.dataset.list+(b.dataset.lv||0):''),b.textContent])});
  // every block must lie inside the printable area of its page
  const fits=p=>p.evaluate(()=>{const g=PageSetter.geo,z=PageSetter.zoom,t=doc.getBoundingClientRect().top,bad=[];for(const b of doc.children){if(b.classList.contains('pb'))continue;const r=b.getBoundingClientRect(),y=(r.top-t)/z,e=(r.bottom-t)/z,n=Math.floor(y/(g.H+24)),a=n*(g.H+24)+g.mt;if(y<a-1||e>a+g.CH+1.5)bad.push([n,b.tagName,y-a,e-a-g.CH,b.textContent.slice(0,30)])}return bad});
  const t=async(n,f)=>{try{await f();console.log('ok   '+n)}catch(e){fails++;console.log('FAIL '+n+'\n'+e.message)}};
  const same=(a,b)=>{let i=0;while(i<a.length&&a[i]===b[i])i++;assert(a===b,`differs at ${i} of ${a.length}/${b.length}: ${JSON.stringify(a.slice(i-20,i+40))} | ${JSON.stringify(b.slice(i-20,i+40))}`)};
  const set=p=>p.evaluate(()=>PageSetter.settings);
  const words=n=>Array.from({length:n},(_,i)=>['market','the','paper','every','margin','quiet','of','line'][i*7%8]+(i%9?'':i)).join(' ')+'.';

  await t('sample text',async()=>{const p=await open();await p.screenshot({path:out+'/empty.png'});await p.click('#sample');const s=await shape(p);console.log(s.map(x=>x[0]).join(' '));
    assert.equal(s[0][0],'p.title');assert(s.some(x=>x[0]==='h1'&&/^1\. Intro/.test(x[1])));assert(s.some(x=>x[0]==='h2'&&/^1\.1/.test(x[1])));assert.equal(s.filter(x=>x[0]==='p.li:ol0').length,4);assert.equal(s.filter(x=>x[0]==='table').length,1);
    assert.deepEqual(await fits(p),[]);await p.screenshot({path:out+'/sample.png'});
    const [d]=await Promise.all([p.waitForEvent('download'),p.click('#word')]);await d.saveAs(out+'/sample.docx');await p.pdf({path:out+'/sample.pdf',preferCSSPageSize:true});
    await p.click('#c-undo');assert.equal((await shape(p)).length,1)});

  await t('long text: split, lossless, stable',async()=>{const p=await open();const text=Array.from({length:40},(_,i)=>words(60+i*17%190)).join('\n\n')+'\n\n'+words(1500);await paste(p,'',text);
    assert.deepEqual(await fits(p),[]);const joined=async()=>(await shape(p)).map(x=>x[1]).join('\n\n');same(await joined(),text);const n=await p.evaluate(()=>PageSetter.pages);console.log('     pages',n);assert(n>10);
    assert(await p.evaluate(()=>{const a=doc.cloneNode(true);PageSetter.reflow();PageSetter.reflow();return a.isEqualNode(doc)}),'layout moved on reflow');
    await p.click('#setup');for(const [id,v] of [['paper','Legal'],['margin','narrow'],['font','Arial'],['space','2'],['size','14']]){await p.selectOption('#'+id,v);assert.deepEqual(await fits(p),[],id);same(await joined(),text)}
    console.log('     reflow ms',await p.evaluate(()=>{const t=performance.now();PageSetter.reflow();return Math.round(performance.now()-t)}))});

  await t('editing across a page break',async()=>{const p=await open();const text=words(1200);await paste(p,'',text);const get=async()=>(await shape(p)).map(x=>x[1]).join('|');
    await p.evaluate(()=>{const f=doc.querySelector('[data-cont]');doc.focus();getSelection().collapse(f.firstChild,0)});
    const at=await p.evaluate(()=>doc.children[0].textContent.length);
    await p.keyboard.press('Backspace');same(await get(),text.slice(0,at-1)+text.slice(at));
    await p.keyboard.type('XY Z');same(await get(),text.slice(0,at-1)+'XY Z'+text.slice(at));
    await p.keyboard.press('Enter');same(await get(),text.slice(0,at-1)+'XY Z|'+text.slice(at));assert.deepEqual(await fits(p),[]);
    await p.keyboard.press('Backspace');same(await get(),text.slice(0,at-1)+'XY Z'+text.slice(at));
    await p.waitForTimeout(700);for(let i=0;i<6;i++)await p.keyboard.press('Control+z');same(await get(),'')});

  await t('Word HTML',async()=>{const p=await open();const w=`<html xmlns:o="urn:schemas-microsoft-com:office:office"><head><style>p{color:red}</style></head><body><!--StartFragment--><p class=MsoTitle>Project Note<o:p></o:p></p><h1 style='color:blue'>Scope<o:p></o:p></h1><p class=MsoNormal style='font-size:9pt;font-family:Comic'>Some <b>bold</b> and <span style='font-style:italic'>slanted</span> text
 over lines.<o:p>&nbsp;</o:p></p><p class=MsoListParagraphCxSpFirst style='mso-list:l0 level1 lfo1'><!--[if !supportLists]--><span style='font-family:Symbol'><span style='mso-list:Ignore'>·<span>&nbsp;&nbsp;</span></span></span><!--[endif]-->First</p><p class=MsoListParagraph style='mso-list:l0 level2 lfo1'><!--[if !supportLists]--><span><span style='mso-list:Ignore'>o </span></span><!--[endif]-->Nested</p><p class=MsoListParagraph style='mso-list:l1 level1 lfo2'><!--[if !supportLists]--><span style='mso-list:Ignore'>1.<span>&nbsp;</span></span><!--[endif]-->One</p><p class=MsoListParagraph style='mso-list:l1 level1 lfo2'><!--[if !supportLists]--><span style='mso-list:Ignore'>2.</span><!--[endif]-->Two</p><table><tr><td rowspan=2><p><b>A</b></p></td><td><p><b>B</b></p></td></tr><tr><td><p>1</p><p>2</p></td></tr></table><img src="file:///x.png" onerror="window.hacked=1"><p><a href="javascript:alert(1)">link</a><script>window.hacked=1</script></p></body></html>`;
    await paste(p,w,'x');const s=await shape(p);assert.deepEqual(s.map(x=>x[0]),['p.title','h1','p','p.li:ul0','p.li:ul1','p.li:ol0','p.li:ol0','table','p']);assert.equal(s[2][1],'Some bold and slanted text over lines.');assert.equal(s[3][1],'First');
    const h=await p.evaluate(()=>PageSetter.clean());assert(/<b>bold<\/b>/.test(h)&&/<i>slanted<\/i>/.test(h)&&!/color|javascript|script/.test(h));assert(!(await p.evaluate(()=>window.hacked)));
    const [d]=await Promise.all([p.waitForEvent('download'),p.click('#word')]);await d.saveAs(out+'/word.docx')});

  await t('chat HTML, nested lists, code, long table',async()=>{const p=await open();const rows=Array.from({length:70},(_,i)=>`<tr><td>Row ${i}</td><td>${words(6+i%20)}</td><td>${i*3}</td></tr>`).join('');
    await paste(p,`<h2>Plan</h2><p>Hello <strong>you</strong></p><ol start="3"><li><p>Three</p><ul><li>in</li></ul></li><li>Four</li></ol><pre><code>a = 1\n  b = 2</code></pre><table><thead><tr><th>Name</th><th>Text</th><th>No</th></tr></thead><tbody>${rows}</tbody></table>`,'x');
    const s=await shape(p);assert.deepEqual(s.map(x=>x[0]),['h1','p','p.li:ol0','p.li:ul1','p.li:ol0','pre','table','p']);assert.deepEqual(await fits(p),[]);
    const n=await p.evaluate(()=>[...doc.querySelectorAll('.li')].map(b=>b.dataset.n));assert.deepEqual(n,['3.','◦','4.']);
    assert.equal(await p.evaluate(()=>{const d=document.createElement('div');d.innerHTML=PageSetter.clean();return d.querySelectorAll('tr').length}),71);
    const [d]=await Promise.all([p.waitForEvent('download'),p.click('#word')]);await d.saveAs(out+'/table.docx');await p.pdf({path:out+'/table.pdf',preferCSSPageSize:true})});

  await t('letter and hard-wrapped text',async()=>{const p=await open();await paste(p,'','To,\nThe Branch Manager\nCity Bank\nMain Road\n\nSubject: Request for a new cheque book\n\nDear Sir,\n\nI hold a savings account in your branch and my cheque\nbook is finished, so please issue a new one to me at the\naddress in your records as early as you can. I will pay\nany charge that applies to this request from the account.\n\nYours faithfully,\nA Customer');const s=await shape(p);console.log(JSON.stringify(s.map(x=>[x[0],x[1].slice(0,24)])));
    assert.deepEqual(s.map(x=>x[0]),['p','p','p','p','p']);assert.equal(s.filter(x=>/^I hold/.test(x[1])&&/account\.$/.test(x[1])).length,1)});

  await t('markdown',async()=>{const p=await open();await paste(p,'','# Guide\n\nUse **this** and `code *x*`.\n\n## Steps\n\n1. One\n2. Two\n   - sub\n\n| A | B |\n|---|---|\n| 1 | 2 |\n\n> said\n\n```\nx < y\n```');const s=await shape(p);assert.deepEqual(s.map(x=>x[0]),['p.title','p','h1','p.li:ol0','p.li:ol0','p.li:ul1','table','p.quote','pre'])});

  await t('typing, lists, break, table, reload',async()=>{const p=await open();await p.click('#doc',{position:{x:200,y:110}});await p.keyboard.type('Hello world');await p.keyboard.press('Enter');await p.click('#c-ul');await p.keyboard.type('one');await p.keyboard.press('Enter');await p.keyboard.type('two');await p.keyboard.press('Tab');await p.keyboard.press('Enter');await p.keyboard.press('Enter');
    await p.keyboard.type('after');let s=await shape(p);assert.deepEqual(s,[['p','Hello world'],['p.li:ul0','one'],['p.li:ul1','two'],['p','after']]);
    await p.keyboard.press('Control+Enter');await p.keyboard.type('page two');assert.equal(await p.evaluate(()=>PageSetter.pages),2);
    await p.selectOption('#style','h1');s=await shape(p);assert.deepEqual(s.at(-1),['h1','page two']);
    await p.click('#c-table');await p.waitForTimeout(600);const b=await p.evaluate(()=>PageSetter.clean());await p.reload();assert.equal(await p.evaluate(()=>PageSetter.clean()),b);
    await p.keyboard.press('Control+a');await p.keyboard.press('Delete');assert.equal((await shape(p)).map(x=>x[1]).join(''),'');await p.keyboard.type('new');assert.equal((await shape(p)).map(x=>x[1]).join(''),'new')});

  await t('phone width and dark',async()=>{const p=await open({width:390,height:800});await p.click('#sample');assert.deepEqual(await fits(p),[]);assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));await p.emulateMedia({colorScheme:'dark'});await p.screenshot({path:out+'/phone.png'});await p.click('#setup');await p.waitForTimeout(100);await p.screenshot({path:out+'/phone-setup.png'});await p.click('#close')});
  
  await t('auto layout: same standard for letter and report, wide sheet turns the page',async()=>{const p=await open();await paste(p,'','To,\nThe Manager\n\nSubject: Leave\n\nDear Sir,\n\nPlease grant me leave for two days.\n\nYours faithfully,\nA');const std=await set(p);assert.equal(std.land,'');assert.equal(std.margin,'normal');assert.equal(std.space,'1.5');
    await p.click('#new');const cell=(r,c)=>r?(c?r*c*100:'Item '+r):'Col '+c;await paste(p,'<table>'+Array.from({length:60},(_,r)=>'<tr>'+Array.from({length:10},(_,c)=>`<td>${cell(r,c)}</td>`).join('')+'</tr>').join('')+'</table>','x');
    assert.equal((await set(p)).land,'1');assert.equal(await p.evaluate(()=>doc.querySelector('table').rows[0].cells[0].tagName),'TH');assert.deepEqual(await fits(p),[]);await p.screenshot({path:out+'/wide.png'});
    const [d]=await Promise.all([p.waitForEvent('download'),p.click('#word')]);await d.saveAs(out+'/wide.docx');await p.pdf({path:out+'/wide.pdf',preferCSSPageSize:true});
    await p.click('#new');await p.click('#sample');assert.deepEqual(await set(p),std)});
  await t('uniform margins, paragraph gap and line spacing',async()=>{const p=await open();const h='<h1>One</h1><p>'+words(90)+'</p><h2>Two</h2><p style="margin:40px;line-height:3">'+words(70)+'</p><ul style="margin:50px"><li>a</li><li>b<ul><li>c</li></ul></li></ul><blockquote>'+words(30)+'</blockquote><pre>x\ny</pre><table><tr><th>A</th><th>B</th></tr><tr><td>1</td><td>2</td></tr></table><h3>Three</h3><p><br></p><p><br></p><p>'+words(60)+'</p>';
    await paste(p,h+h+h,'x');assert.deepEqual(await fits(p),[]);
    const m=()=>p.evaluate(()=>{const g=PageSetter.geo,z=PageSetter.zoom,D=doc.getBoundingClientRect(),gaps=new Set,lines=new Set,left=new Set,right=new Set,top=new Set;let q=null;
      for(const b of doc.children){const r=b.getBoundingClientRect(),c=getComputedStyle(b),y=(r.top-D.top)/z,n=Math.floor(y/(g.H+24));left.add(Math.round((r.left-D.left)/z));right.add(Math.round((D.right-r.right)/z));if(q&&q.n===n)gaps.add(Math.round((r.top-q.b)/z*10)/10);else top.add(Math.round(y-n*(g.H+24)));q={n,b:r.bottom};lines.add(Math.round(parseFloat(c.lineHeight)/parseFloat(c.fontSize)*100)/100)}
      return {left:[...left],right:[...right],top:[...top],bottom:Math.round(g.H-g.mt-g.CH),gaps:[...gaps],lines:[...lines]}});
    const a=await m();console.log('    ',JSON.stringify(a));assert.deepEqual([a.left,a.right,a.top,a.bottom],[[96],[96],[96],96]);assert(Math.max(...a.gaps)-Math.min(...a.gaps)<=.2&&Math.abs(a.gaps[0]-8*96/72)<.2);assert.equal(a.lines.length,1);
    await p.click('#setup');await p.selectOption('#gap','12');const b=await m();assert(b.gaps.every(x=>Math.abs(x-16)<.2),JSON.stringify(b.gaps));await p.click('#close');await p.screenshot({path:out+'/uniform.png'});
    const [d]=await Promise.all([p.waitForEvent('download'),p.click('#word')]);await d.saveAs(out+'/uniform.docx');await p.pdf({path:out+'/uniform.pdf',preferCSSPageSize:true})});
  await t('manual margins: each side, kept on paste and reload, in print and Word',async()=>{const p=await open();await p.click('#setup');
    for(const [k,v] of [['t','3'],['b','1.5'],['l','4'],['r','2']])await p.fill('#m-'+k,v);assert.equal((await set(p)).margin,'custom');await p.click('#close');
    await paste(p,'',Array.from({length:14},()=>words(120)).join('\n\n'));assert.deepEqual(await fits(p),[]);
    const cm=()=>p.evaluate(()=>{const z=PageSetter.zoom,g=PageSetter.geo,D=doc.getBoundingClientRect(),b=doc.children[0].getBoundingClientRect(),c=x=>Math.round(x/96*254)/100;return [c((b.top-D.top)/z),c(g.H-g.mt-g.CH),c((b.left-D.left)/z),c((D.right-b.right)/z)]});
    assert.deepEqual(await cm(),[3,1.5,4,2]);await p.screenshot({path:out+'/manual.png'});
    const [d]=await Promise.all([p.waitForEvent('download'),p.click('#word')]);await d.saveAs(out+'/manual.docx');await p.pdf({path:out+'/manual.pdf',preferCSSPageSize:true});
    await p.reload();assert.deepEqual(await cm(),[3,1.5,4,2]);await p.click('#setup');await p.screenshot({path:out+'/manual-setup.png'});
    await p.fill('#m-l','99');await p.press('#m-l','Tab');assert.equal(await p.inputValue('#m-l'),'4');
    await p.fill('#m-l','10');await p.fill('#m-r','10');await p.selectOption('#paper','Letter');assert.deepEqual(await fits(p),[]);assert(await p.evaluate(()=>PageSetter.geo.CW>=191));
    await p.selectOption('#margin','normal');assert.deepEqual(await cm(),[2.54,2.54,2.54,2.54]);assert.equal(await p.inputValue('#m-l'),'2.54')});
  await t('open .docx: own files come back the same',async()=>{for(const f of ['sample','table','word','wide']){const p=await open();await p.setInputFiles('#docfile',out+'/'+f+'.docx');await p.waitForFunction(()=>!PageSetter.clean().startsWith('<p><br></p>'));const s=await shape(p);assert.deepEqual(await fits(p),[]);
      if(f==='sample'){const q=await open();await q.click('#sample');assert.deepEqual(s,await shape(q))}
      if(f==='table'){assert.deepEqual(await p.evaluate(()=>[...doc.querySelectorAll('.li')].map(b=>b.dataset.n)),['3.','◦','4.'])}
      if(f==='word')assert.equal(await p.evaluate(()=>doc.querySelector('table').rows[0].cells[0].rowSpan),2)}});
  await t('open .docx from python-docx, replaces and undoes',async()=>{const f=path.join(__dirname,'fixture.docx');const p=await open();await p.click('#sample');const before=await shape(p);await p.setInputFiles('#docfile',f);await p.waitForFunction(()=>/Fixture/.test(doc.textContent));const s=await shape(p);console.log('    ',s.map(x=>x[0]).join(' '));
    assert.deepEqual(s.map(x=>x[0]),['p.title','h1','p','p.li:ul0','p.li:ul0','p.li:ol0','p.li:ol0','table','p.fig','div.pb','h1','p']);assert.equal((await set(p)).head,'Fixture header');assert(await p.evaluate(()=>doc.querySelector('img').naturalWidth>0));
    await p.click('#c-undo');assert.deepEqual(await shape(p),before)});
  await t('paste with focus elsewhere, paste button',async()=>{const p=await open();await p.context().grantPermissions(['clipboard-read','clipboard-write']);await p.focus('#open');await p.evaluate(()=>{const d=new DataTransfer;d.setData('text/plain','Hello there');document.activeElement.dispatchEvent(new ClipboardEvent('paste',{clipboardData:d,bubbles:true,cancelable:true}))});assert.equal((await shape(p))[0][1],'Hello there');
    await p.click('#new');await p.evaluate(()=>navigator.clipboard.writeText('- a\n- b'));await p.click('#paste-btn');await p.waitForFunction(()=>doc.querySelectorAll('.li').length===2)});
  await t('no script errors',async()=>assert.deepEqual(errs,[]));
  await br.close();console.log('files in '+out);process.exit(fails?1:0);
})();
