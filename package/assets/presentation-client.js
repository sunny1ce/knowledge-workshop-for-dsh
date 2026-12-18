(() => {
  'use strict';
  const pages = [...document.querySelectorAll('.course-slide')];
  const byId = id => document.getElementById(id);
  let current = 1;
  const speaker = window.parent !== window && new URLSearchParams(location.search).get('speaker');
  if(speaker){
    document.querySelector('.presentation .topline')?.setAttribute('hidden','');
    document.body.classList.add('rehearsing');
  }
  const params=new URLSearchParams(location.search),reader=params.get('reader'),key=params.get('readingKey');
  function record(question,correct){
    if(reader&&key&&parent!==window&&/^https?:\/\/[^/?#]+$/.test(reader))
      parent.postMessage({type:'workshop-reading',key,page:current,question,correct},reader);
  }
  document.addEventListener('workshop-answer',event=>record(event.detail.question,event.detail.correct));
  function fitCurrentVisual(){
    const page=pages[current-1];
    page.classList.remove('compact-proof');
    if(page.querySelector('.mapped-body')){
      page.style.minHeight='';
      if(innerWidth>=960){
        const boxes=[...page.querySelectorAll('.mapped-body,.mapped-figure')];
        // Template offsets are percentages: increasing height also moves content down.
        const height=page.clientHeight;
        const required=Math.max(...boxes.map(box=>{
          const top=box.offsetTop;
          if(top+box.scrollHeight<=height)return height;
          if(getComputedStyle(box).position==='absolute'){
            const remaining=height-top;
            if(remaining>0)return Math.ceil((box.scrollHeight+16)*height/remaining);
          }
          return top+box.scrollHeight+16;
        }));
        if(required>height)page.style.minHeight=required+'px';
      }
    }
    const visual=pages[current-1]?.querySelector('.slide-visual');if(!visual)return;
    visual.classList.remove('visual-stacked');
    const last=page.querySelector(':scope > ul li:last-child');
    if(innerWidth>=960&&visual.matches('.visual-derivation')&&last){
      const limit=document.querySelector('.slide-controls').getBoundingClientRect().top;
      if(last.getBoundingClientRect().bottom+8>limit)page.classList.add('compact-proof');
    }
    if([...visual.querySelectorAll('.visual-box')].some(box=>box.scrollHeight>box.clientHeight+2||box.scrollWidth>box.clientWidth+2))visual.classList.add('visual-stacked');
  }
  const reveal=document.createElement('button');
  reveal.type='button';reveal.id='reveal-step';reveal.hidden=true;
  const topbar=byId('fullscreen').parentElement;
  byId('fullscreen').before(reveal);
  const proofs=pages.filter(p=>p.querySelector('.visual-derivation .visual-box'));
  const stage=document.querySelector('.presentation');
  const scope=[stage.dataset.revision,location.pathname,reader?'student:'+key:speaker?'rehearsal':'presentation'].join('|');
  const progress=new Map();
  const pageKey=page=>page.dataset.pageKey||page.id;
  const newSession=()=>Array.from(crypto.getRandomValues(new Uint32Array(4))).join('-');
  let session=history.state?.scope===scope?history.state.session:newSession();
  const storageKey=()=> 'workshop-steps:'+session;
  function persist(){
    if(!proofs.length)return;
    const state={scope,session,mode,page:current,steps:[...progress]};
    try{history.replaceState({...history.state,scope,session,stepping:mode==='on'||progress.size>0},'', '#slide-'+current);}catch{}
    try{sessionStorage.setItem(storageKey(),JSON.stringify(state));}catch{}
  }
  let step=-1,mode='default';
  if(proofs.length&&history.state?.scope===scope){
    try{
      const saved=JSON.parse(sessionStorage.getItem(storageKey()));
      if(saved?.scope!==scope||saved.session!==session||!['on','off','default'].includes(saved.mode)||!Array.isArray(saved.steps))throw Error();
      for(const [id,n] of saved.steps){
        const page=proofs.find(p=>pageKey(p)===id);
        if(!page||!Number.isInteger(n)||n<0||n>page.querySelectorAll('.visual-box').length+1)throw Error();
        progress.set(id,n);
      }
      mode=saved.mode;
    }catch{progress.clear();mode=history.state?.stepping?'on':'default';}
  }
  const enabled=p=>mode==='on'||mode==='default'&&p.hasAttribute('data-step-start');
  function control(id,label,click){
    const b=document.createElement('button');
    b.type='button';b.id=id;b.textContent=label;b.onclick=click;
    byId('fullscreen').before(b);b.hidden=!proofs.length;
    return b;
  }
  const toggle=control('step-mode','开启分步',()=>{
    mode=toggle.textContent==='全部展开'?'off':'on';prepare();show(current);
  });
  const skip=control('skip-proof','跳过本页',()=>show(current+1));
  const reset=control('reset-proof','重置本页',()=>setStep(0));
  const restart=control('restart-proof','重新开课',()=>{
    try{sessionStorage.removeItem(storageKey());}catch{}
    if(mode==='default'&&progress.size)mode='on';
    session=newSession();progress.clear();prepare();show(1);
  });
  function prepare(){
    for(const page of proofs){
      const heading=page.querySelector('h1');
      heading.dataset.original??=heading.textContent;
      const destination=heading.dataset.original.match(/最后一位?比特.*到达\s*([\w一-龥]+)$/);
      heading.dataset.question=destination?'最后一比特何时到达 '+destination[1]+'？':'请逐步推导结果';
      const index=pages.indexOf(page);
      byId('slide-select').options[index].textContent=(index+1)+'. '+((enabled(page)||mode!=='off'&&progress.has(pageKey(page)))?heading.dataset.question:heading.dataset.original);
    }
  }
  function setStep(n){
    step=n;progress.set(pageKey(pages[current-1]),n);persist();displaySteps();fitCurrentVisual();
  }
  function advance(direction){
    const count=pages[current-1].querySelectorAll('.visual-derivation .visual-box').length;
    if(step>=0&&count&&(direction>0?step<=count:step>0))setStep(step+direction);
    else show(current+direction);
  }
  prepare();
  function displaySteps(){
    const page=pages[current-1],rows=[...page.querySelectorAll('.visual-derivation .visual-box')];
    reveal.hidden=!rows.length;
    skip.hidden=reset.hidden=!rows.length||step<0;
    skip.disabled=current===pages.length;
    restart.hidden=!proofs.length||mode!=='on'&&!proofs.some(enabled)&&!progress.size;
    toggle.textContent=enabled(page)||step>=0?'全部展开':'开启分步';
    if(!rows.length)return;
    const heading=page.querySelector('h1');
    if(!topbar.getClientRects().length)page.querySelector('.slide-meta')?.append(reveal);
    else byId('fullscreen').before(reveal);
    const title=step<0?heading.dataset.original:heading.dataset.question;
    if(heading.textContent!==title)heading.textContent=title;
    byId('slide-select').options[current-1].textContent=current+'. '+title;
    document.title=current+' / '+pages.length+' · '+title;
    rows.forEach((row,i)=>row.style.visibility=step>=0&&i>=step?'hidden':'');
    const conclusion=page.querySelector(':scope > ul,.mapped-body > ul');
    if(conclusion)conclusion.style.visibility=step>=0&&step<=rows.length?'hidden':'';
    reveal.textContent=step<0?'逐步展示':step<rows.length?'已显示 '+step+'/'+rows.length+' 步 · 下一步':step===rows.length?'显示总式':'已全部展开';
  }
  reveal.onclick=()=>{
    const count=pages[current-1].querySelectorAll('.visual-derivation .visual-box').length;
    if(step>count){show(current+1);return;}if(mode==='off')mode='default';setStep(step+1);
  };
  function show(value) {

    current = Math.max(1, Math.min(pages.length, Number.isInteger(value) ? value : 1));
    const activePage=pages[current-1];
    step=mode==='off'?-1:progress.get(pageKey(activePage))??(enabled(activePage)?0:-1);
    pages.forEach((page, index) => { page.hidden = index !== current - 1; });
    byId('slide-select').value = String(current);
    byId('slide-position').textContent = current + ' / ' + pages.length;
    byId('previous-slide').disabled = current === 1;
    byId('next-slide').disabled = current === pages.length;
    if(proofs.length)persist();else history.replaceState(null, '', '#slide-' + current);
    if(!proofs.includes(activePage))document.title = current + ' / ' + pages.length + ' · ' + activePage.querySelector('h1').textContent;
    window.mountModules?.(pages[current-1]);
    // Reset only the presentation's scroll containers. Embedded editors stay in place.
    for(let node=pages[current-1];node;node=node.parentElement)node.scrollTop=0;
    window.scrollTo({top:0,left:0,behavior:'instant'});
    displaySteps();
    stage.removeAttribute('data-booting');
    fitCurrentVisual();
    record();
    // Only the slide number crosses the frame boundary. Notes stay in the editor.
    if (speaker && /^https?:\/\/[^/?#]+$/.test(speaker)) {
      try { window.parent.postMessage({type:'workshop-rehearsal-slide',page:current}, speaker); } catch {}
    }
  }
  function fromHash() {
    const match = location.hash.match(/^#slide-(\d+)$/);
    show(match ? Number(match[1]) : 1);
  }
  byId('previous-slide').onclick = () => advance(-1);
  byId('next-slide').onclick = () => advance(1);
  byId('slide-select').onchange = event => show(Number(event.target.value));
  byId('fullscreen').onclick = async () => {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await document.documentElement.requestFullscreen();
    } catch {
      byId('presentation-status').textContent = '浏览器未能切换全屏，可使用 F11 进入浏览器全屏。';
    }
  };
  document.addEventListener('fullscreenchange', () => {
    requestAnimationFrame(fitCurrentVisual);
    byId('fullscreen').textContent = document.fullscreenElement ? '退出全屏' : '全屏放映';
  });
  document.addEventListener('keydown', event => {
    if (event.ctrlKey || event.metaKey || event.altKey ||
        event.defaultPrevented || event.target.closest('.module-card,input,select,textarea,button:not(#previous-slide,#next-slide,#fullscreen,#reveal-step,#step-mode,#skip-proof,#reset-proof,#restart-proof),a,[contenteditable]')) return;
    const targets = { ArrowLeft: current - 1, PageUp: current - 1, ArrowRight: current + 1, PageDown: current + 1, Home: 1, End: pages.length };
    if (!(event.key in targets)) return;
    event.preventDefault();
    if(event.key==='Home'||event.key==='End')show(targets[event.key]);else advance(targets[event.key]-current);
  });
  window.addEventListener('hashchange', fromHash);
  window.addEventListener('load',()=>requestAnimationFrame(()=>window.scrollTo(0,0)),{once:true});
  window.addEventListener('resize',fitCurrentVisual);
  document.fonts?.ready.then(fitCurrentVisual);
  fromHash();
})();
