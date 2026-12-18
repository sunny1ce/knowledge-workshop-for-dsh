/** Runs only on the isolated browser used for an explicit verification request. */
export async function auditSlides(browser,url,{timeoutMs=5000}={}){
 const context=await browser.newContext({serviceWorkers:'block'}),issues=[];
 const result={status:'failed',pages:0,checkedViews:0,issues,modules:{checked:0,issues:[]},pptxChecked:false,teachingCorrectnessChecked:false};
 try{
  const origin=new URL(url).origin;
  await context.route('**/*',async route=>{const target=new URL(route.request().url());if(['http:','https:'].includes(target.protocol)&&target.origin!==origin){issues.push({code:'external-resource',message:'课件尝试加载外部资源。'});await route.abort();}else await route.continue();});
  await context.routeWebSocket('**/*',route=>{issues.push({code:'external-socket',message:'版式检查不允许建立网络连接。'});route.close();});
  context.on('response',response=>{if(response.status()>=400)issues.push({code:'resource-error',message:`资源加载失败：${new URL(response.url()).pathname}（${response.status()}）。`});});
  context.on('requestfailed',request=>issues.push({code:'request-failed',message:`资源请求失败：${new URL(request.url()).pathname}。`}));
  const page=await context.newPage();page.setDefaultTimeout(timeoutMs);page.on('pageerror',error=>issues.push({code:'page-error',message:error.message.slice(0,400)}));
  await page.goto(new URL('presentation.html',url).href,{waitUntil:'load',timeout:timeoutMs});
  result.pages=await page.locator('.course-slide').count();
  if(!result.pages||result.pages>61)throw Error('课件页数量无效，无法进行版式检查。');
  if(result.pages>1){
   await page.locator('#next-slide').click();
   await page.locator('#slide-2').waitFor({state:'visible'});
   await page.locator('#previous-slide').click();
   await page.locator('#slide-1').waitFor({state:'visible'});
  }
  for(const viewport of [{width:1366,height:900},{width:390,height:844}]){
   await page.setViewportSize(viewport);
   let timer;
   const checked=await Promise.race([page.evaluate(async expectedPages=>{
    // Resize observers and the responsive layout run on the next rendering frame.
    await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
    await Promise.race([document.fonts.ready,new Promise(resolve=>setTimeout(resolve,1000))]);
    const pages=[...document.querySelectorAll('.course-slide')],found=[];const select=document.querySelector('#slide-select');
    let moduleCount=0;
    if(!pages.length||pages.length!==expectedPages)throw Error('课件页面数量发生变化或页面缺失，本次检查不完整。');
    if(!select)throw Error('缺少课件翻页入口。');
    for(let index=0;index<pages.length;index++){
     select.value=String(index+1);select.dispatchEvent(new Event('change',{bubbles:true}));
     const slide=pages[index],add=(code,message)=>found.push({page:index+1,width:innerWidth,code,message});
     if(slide.hidden||!slide.checkVisibility({checkOpacity:true,checkVisibilityCSS:true})){add('hidden-slide','翻页后课件页仍不可见。');continue;}
     const conclusion=slide.querySelector(':scope > ul li:last-child');
     if(innerWidth>=960&&conclusion&&slide.querySelector('.visual-derivation')&&conclusion.getBoundingClientRect().bottom>document.querySelector('.slide-controls').getBoundingClientRect().top+1)
       add('covered-conclusion','推导结论超出首屏，请压缩内容或拆分步骤。');
     const cards=[...slide.querySelectorAll('.module-card')];
     if(slide.matches('.has-modules')&&!cards.length)add('module-missing','本页未挂载模块。');
     if(cards.length){
       const end=performance.now()+2200;
       while(cards.some(c=>c.dataset.status==='loading')&&performance.now()<end)await new Promise(r=>setTimeout(r,30));
       for(const card of cards){
         moduleCount++;
         const name=card.dataset.module;
         if(card.dataset.status!=='ready')add('module-runtime',name+' 加载或运行失败。');
         if(!card.checkVisibility()||card.scrollWidth>card.clientWidth+2)add('module-overflow',name+' 容器不可见或溢出。');
         const selectStep=card.querySelector('select');
         if(selectStep&&!selectStep.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowRight',bubbles:true,cancelable:true})))add('module-focus',name+' 操作与翻页冲突。');
       }
     }
     const heading=slide.querySelector('h1');if(!heading||!heading.checkVisibility({checkOpacity:true,checkVisibilityCSS:true}))add('hidden-title','本页标题不可见。');
     if(document.documentElement.scrollWidth>innerWidth+2)add('horizontal-overflow','页面宽度超出当前窗口。');
     for(const element of slide.querySelectorAll('h1,h2,p,li,code,th,td,.visual-box')){
      const style=getComputedStyle(element),rect=element.getBoundingClientRect();if(!rect.width||!rect.height||style.visibility==='hidden'||style.display==='none')continue;
      if(element.scrollHeight>element.clientHeight+3||element.scrollWidth>element.clientWidth+3)add('text-overflow',`${element.tagName.toLowerCase()} 内容超出分配空间。`);
      if(!element.classList.contains('visual-box')&&parseFloat(style.fontSize)<16)add('small-text',`${element.tagName.toLowerCase()} 字号小于16px，投屏可能难以阅读。`);
     }
     const boxes=[...slide.querySelectorAll('.visual-box')].filter(e=>e.getBoundingClientRect().width>0);
     for(let a=0;a<boxes.length;a++)for(let b=a+1;b<boxes.length;b++){
      const x=boxes[a].getBoundingClientRect(),y=boxes[b].getBoundingClientRect();
      if(Math.min(x.right,y.right)-Math.max(x.left,y.left)>3&&Math.min(x.bottom,y.bottom)-Math.max(x.top,y.top)>3)add('diagram-overlap','两个图解文字区发生重叠。');
     }
    }
    if(pages.some(p=>!p.isConnected)||document.querySelectorAll('.course-slide').length!==expectedPages)
      throw Error('检查期间课件页发生变化，请重新验收。');
    return{issues:found,pages:pages.length,moduleCount};
   },result.pages),new Promise((resolve,reject)=>{timer=setTimeout(()=>reject(Error('课件版式检查超时，页面可能包含阻塞脚本。')),Math.max(1000,timeoutMs*2));})]).finally(()=>clearTimeout(timer));
   result.modules.checked+=checked.moduleCount;
   result.modules.issues.push(...checked.issues.filter(i=>i.code.startsWith('module-')));
   issues.push(...checked.issues);result.checkedViews+=checked.pages;
  }
  const proofs=await page.locator('.course-slide:has(.visual-derivation)').evaluateAll(nodes=>nodes.map(n=>Number(n.id.slice(6))));
  if(proofs.length){
   await page.setViewportSize({width:1366,height:768});
   result.derivationChecks=[];
   for(const n of proofs){
    await page.locator('#slide-select').selectOption(String(n));
    const bounds=await page.locator('#slide-'+n).evaluate(async slide=>{
      await new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done)));
      const last=slide.querySelector(':scope > ul li:last-child');
      return last?{bottom:last.getBoundingClientRect().bottom,limit:Math.min(innerHeight,document.querySelector('.slide-controls').getBoundingClientRect().top)}:null;
    });
    if(!bounds)continue;
    result.derivationChecks.push({page:n,width:1366,height:768,...bounds});
    if(bounds.bottom>bounds.limit+1)issues.push({page:n,width:1366,height:768,code:'covered-conclusion',message:'低高度窗口遮挡推导结论，请精简或拆分推导。'});
   }
  }
  result.status=issues.length?'failed':'passed';
 }catch(error){issues.push({code:'audit-error',message:error.message.slice(0,600)});}
 finally{await context.close();}
 // Avoid repeating the same diagnostic for nested text nodes.
 result.issues=[...new Map(issues.map(i=>[JSON.stringify(i),i])).values()];return result;
}
