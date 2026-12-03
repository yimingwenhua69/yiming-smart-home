import { chromium } from 'playwright';
import {mkdir, writeFile} from 'node:fs/promises';
const base='http://127.0.0.1:4173';
const out='interaction-evidence';
await mkdir(out,{recursive:true});
const browser=await chromium.launch({headless:true,args:['--no-sandbox']});
const results=[];
async function test(name,viewport,runner){
 const context=await browser.newContext({viewport, reducedMotion:'reduce'});
 const page=await context.newPage();let result={name,viewport:viewport.width,status:'passed',observations:[]};
 try{await runner(page,result.observations)}catch(e){result.status='failed';result.error=String(e).slice(0,700)}
 try{await page.screenshot({path:out+'/'+name+'.png',animations:'disabled'})}catch{}
 results.push(result);await context.close();
}
const mobile={width:390,height:844}, desktop={width:1440,height:900};
await test('mobile-menu-toggle',mobile,async(p,notes)=>{
 await p.goto(base+'/',{waitUntil:'networkidle'});
 const toggle=p.locator('#menu-toggle'),menu=p.locator('#nav-menu');
 if(await toggle.getAttribute('aria-expanded')!=='false')throw Error('initial state not closed');
 await toggle.click();
 if(await toggle.getAttribute('aria-expanded')!=='true'||await menu.isHidden())throw Error('menu did not open');
 notes.push('menu opens with aria-expanded=true');
 await toggle.click();
 if(await toggle.getAttribute('aria-expanded')!=='false'||await menu.isVisible())throw Error('menu did not close');
 notes.push('menu closes with aria-expanded=false');
});
await test('mobile-submenu',mobile,async(p,notes)=>{
 await p.goto(base+'/',{waitUntil:'networkidle'});
 await p.locator('#menu-toggle').click();
 const trigger=p.locator('[data-submenu-toggle="Pages"]').first();
 await trigger.click();
 if(await trigger.getAttribute('aria-expanded')!=='true')throw Error('submenu not expanded');
 const submenu=p.locator('[data-submenu="Pages"]').first();
 if(!(await submenu.isVisible()))throw Error('submenu content hidden');
 notes.push('Pages submenu is visible');
 await trigger.click();
 if(await trigger.getAttribute('aria-expanded')!=='false'||await submenu.isVisible())throw Error('submenu did not collapse');
 notes.push('Pages submenu closes');
});
await test('mobile-navigation',mobile,async(p,notes)=>{
 await p.goto(base+'/',{waitUntil:'networkidle'});
 await p.locator('#menu-toggle').click();
 await p.locator('#nav-menu a[data-nav-url="/features"]').first().click();
 await p.waitForURL(url=>url.pathname.replace(/\/$/,'')==='/features',{timeout:12000});
 if(!(await p.locator('main h1').count()))throw Error('missing destination heading');
 notes.push('Home -> Features with rendered destination h1');
});
await test('desktop-navigation',desktop,async(p,notes)=>{
 await p.goto(base+'/',{waitUntil:'networkidle'});
 await p.locator('#nav-menu a[data-nav-url="/about"]').first().click();
 await p.waitForURL(url=>url.pathname.replace(/\/$/,'')==='/about',{timeout:12000});
 if(!(await p.locator('main h1').count()))throw Error('missing destination heading');
 notes.push('Home -> About with rendered destination h1');
});
for(const view of [{name:'desktop',vp:desktop},{name:'mobile',vp:mobile}]){
 await test(view.name+'-faq',view.vp,async(p,notes)=>{
  await p.goto(base+'/pricing',{waitUntil:'networkidle'});
  const faq=p.locator('[role="button"][aria-expanded]').filter({has:p.locator('h3')}).first();
  if(await faq.count()===0)throw Error('FAQ accordion missing');
  await faq.scrollIntoViewIfNeeded();
  await p.waitForFunction(() => [...document.querySelectorAll('astro-island')].every(el=>!el.hasAttribute('ssr')), {timeout:12000});
  if(await faq.getAttribute('aria-expanded')!=='false')throw Error('FAQ unexpected initial state');
  await faq.click();
  if(await faq.getAttribute('aria-expanded')!=='true')throw Error('FAQ did not expand');
  notes.push('FAQ expanded');
  await faq.press('Enter');
  if(await faq.getAttribute('aria-expanded')!=='false')throw Error('FAQ not keyboard-operable');
  notes.push('FAQ collapsed with Enter');
 });
}
await browser.close();
const failure=results.filter(r=>r.status==='failed');
const summary={checked:results.length,passed:results.length-failure.length,failed:failure.length,results};
await writeFile(out+'/interaction-report.json',JSON.stringify(summary,null,2));
console.log(JSON.stringify(summary,null,2));
if(failure.length)process.exitCode=1;
