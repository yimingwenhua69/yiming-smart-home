import { createRequire } from 'node:module';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
const require = createRequire(resolve(process.cwd(), 'package.json'));
const { chromium } = require('playwright');
const pages = [
  ['home','/'], ['about','/about'], ['features','/features'],
  ['pricing','/pricing'], ['blog','/blog'], ['cases','/case-studies'],
  ['integrations','/integrations'], ['contact','/contact'],
  ['login','/login'], ['signup','/sign-up'],
];
const viewports = [
  { name:'desktop', width:1440, height:900, isMobile:false },
  { name:'mobile', width:390, height:844, isMobile:true, deviceScaleFactor:1 }
];
await mkdir('browser-evidence', { recursive:true });
const browser = await chromium.launch({ headless:true, args:['--no-sandbox'] });
const results=[];
for(const viewport of viewports){
  const context=await browser.newContext({
    viewport:{width:viewport.width,height:viewport.height},
    isMobile:viewport.isMobile, deviceScaleFactor:1,
    reducedMotion:'reduce', ignoreHTTPSErrors:true
  });
  for(const [name,path] of pages){
    const page=await context.newPage();
    const consoleErrors=[];
    const pageErrors=[];
    const failedRequests=[];
    page.on('console',m=>{if(m.type()==='error')consoleErrors.push(m.text().slice(0,300))});
    page.on('pageerror',e=>pageErrors.push(String(e).slice(0,300)));
    page.on('requestfailed',r=>failedRequests.push(r.url().slice(0,180)));
    let status=null, title='', heading='', screenshot='', failure='';
    let images={total:0,broken:0};
    try{
      const response=await page.goto('http://127.0.0.1:4173'+path,{waitUntil:'networkidle',timeout:30000});
      status=response?.status()??null;
      await page.waitForTimeout(300);
      title=await page.title();
      heading=(await page.locator('h1').first().textContent({timeout:5000})||'').trim().slice(0,160);
      if(name==='home'){
        await page.evaluate(async()=>{for(let y=0;y<document.body.scrollHeight;y+=700){window.scrollTo(0,y);await new Promise(r=>setTimeout(r,60))}window.scrollTo(0,0)});
      }
      images=await page.locator('img').evaluateAll(els=>({
        total:els.length,
        broken:els.filter(im=>im.complete && im.naturalWidth===0).length
      }));
      screenshot='browser-evidence/'+viewport.name+'-'+name+'.png';
      await page.screenshot({path:screenshot,fullPage:false,animations:'disabled'});
      if(!status || status>=400)failure='HTTP '+status;
      else if(!title)failure='empty page title';
      else if(pageErrors.length)failure='browser runtime error';
    }catch(e){failure=String(e).slice(0,400)}
    results.push({viewport:viewport.name,page:name,path,status,title,heading,images,pageErrors,consoleErrors,failedRequests,screenshot,failure});
    await page.close();
  }
  await context.close();
}
await browser.close();
const failures=results.filter(x=>x.failure);
const summary={checked:results.length,passed:results.length-failures.length,failed:failures.length,desktop:results.filter(x=>x.viewport==='desktop').length,mobile:results.filter(x=>x.viewport==='mobile').length,results};
await writeFile('browser-evidence/report.json',JSON.stringify(summary,null,2));
await writeFile('browser-evidence/SUMMARY.md','# PowerAI Browser Acceptance\n\n'+
  'Checked: '+summary.checked+'; Passed: '+summary.passed+'; Failed: '+summary.failed+'\n\n'+
  results.map(x=>'- '+x.viewport+' '+x.path+' : HTTP '+x.status+', heading '+JSON.stringify(x.heading)+', broken images '+x.images.broken+', runtime errors '+x.pageErrors.length+(x.failure?' **FAIL '+x.failure+'**':'')).join('\n')+'\n');
console.log(JSON.stringify({checked:summary.checked,passed:summary.passed,failed:summary.failed,failures:failures.map(x=>({page:x.path,viewport:x.viewport,failure:x.failure}))},null,2));
if(failures.length)process.exitCode=1;
