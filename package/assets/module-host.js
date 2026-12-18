(() => {
  const library=JSON.parse(document.getElementById('module-spec').textContent);
  const memory=new Map(), shared=new Map(), active=new Map();
  const element=(tag,text,parent)=>{
    const node=document.createElement(tag);node.textContent=text;
    parent.append(node);return node;
  };
  function mount(section,block,flow){
    const m=library.modules.find(v=>v.id===block.moduleId);
    const props={...m.props,...block.propsOverride};
    const steps=block.stepRange?m.steps.slice(m.steps.findIndex(s=>s.id===block.stepRange[0]),1+m.steps.findIndex(s=>s.id===block.stepRange[1])):m.steps;
    const key=section.id+'/'+block.id;
    const assessing=m.kind==='quiz'||props.mode==='predict'||props.mode==='test';
    const keys=assessing?[]:(m.state?.sharedKeys||[]).filter(k=>flow.sharedState?.includes(k));
    const persistent=!flow.reset||flow.reset==='course';
    const fresh=()=>({state:structuredClone(m.state?.initial||{}),index:0,done:[],attempts:{},selected:new Map()});
    let record=persistent&&memory.get(key)||fresh();
    if(persistent)memory.set(key,record);
    for(const k of keys)if(shared.has(k))record.state[k]=shared.get(k);
    const card=element('article','',section.querySelector('.module-grid'));
    card.className='module-card slot-'+block.slot;card.dataset.module=m.id;card.dataset.status='loading';
    if(block.frame){
      const {x,y,w,h}=block.frame;
      card.parentElement.classList.add('positioned');
      card.style.gridArea=(y+1)+' / '+(x+1)+' / span '+h+' / span '+w;
    }
    const header=element('header','',card);
    element('strong',m.title,header);
    const button=(name,parent,fn)=>{const b=element('button',name,parent);b.type='button';b.onclick=fn;return b;};
    const stage=element('div','',card);
    const guide=element('div','',card);guide.className='module-guide';
    const stepSelect=element('select','',guide);stepSelect.setAttribute('aria-label','选择实验步骤');
    steps.forEach((s,i)=>stepSelect.add(new Option((i+1)+' / '+steps.length+'　'+s.instruction,i)));
    const expectation=element('div','',guide);
    const footer=element('footer','',card);
    const status=element('span','',footer);status.setAttribute('role','status');
    const hint=element('div','',card);hint.className='module-hint';hint.hidden=true;
    let frame,timer,free=false;
    function post(type,payload){frame?.contentWindow?.postMessage({source:'workshop-host',moduleId:m.id,type,payload},'*');}
    const prompt='请先独立作答，完成后查看解析。';
    function feedback(step,complete){
      if(!assessing)return '预期观察　'+step.expectation;
      if(!complete)return prompt;
      const explanation=step.expectation?.trim();
      return !explanation||explanation===step.hint?.trim()||explanation==='回答正确'?'回答正确':'解析　'+explanation;
    }
    function restore(){
      const step=steps[record.index],complete=record.done.includes(step.id);
      expectation.textContent=feedback(step,complete);
      if(m.kind==='quiz'){
        stage.querySelectorAll('button').forEach((button,i)=>button.setAttribute('aria-pressed',String(record.selected.get(step.id)===i)));
        card.dataset.complete=String(complete);
        card.dataset.conceal=props.hideUntilCorrect??(m.origin==='builtin'&&m.id==='binary-quiz'?'binary':'');
        syncVisibility(section);
      }
      tip.hidden=assessing&&complete;
      status.textContent=complete?'已完成':record.attempts[step.id]?'尚未达到预期，请再试一次':'待操作';
    }
    function draw(){
      const step=steps[record.index];stepSelect.value=String(record.index);
      restore();
      hint.textContent=step.hint||(assessing?'请对照题目条件重新判断。':step.expectation);
      hint.hidden=!record.attempts[step.id];
      post('slide-step',step.id);
    }
    function check(value){
      const s=steps[record.index];
      const ok=s.check?.type==='contains'?String(value).includes(String(s.check.value)):s.check?String(value)===String(s.check.value):value===true;
      if(m.kind==='quiz')document.dispatchEvent(new CustomEvent('workshop-answer',{detail:{question:block.id+'/'+s.id,correct:ok}}));
      if(ok&&!record.done.includes(s.id))record.done.push(s.id);
      if(!ok){
        record.done=record.done.filter(id=>id!==s.id);
        const count=record.attempts[s.id]=(record.attempts[s.id]||0)+1;
        const reason=Object.hasOwn(props.feedback||{},String(value))?props.feedback[String(value)]:s.hint;
        hint.textContent=(reason||'请对照题目条件重新判断。')+(count>1?' 再试一次，先逐项排除不符合条件的选项。':'');
        hint.hidden=false;
      }else{
        hint.hidden=true;hint.textContent='';record.attempts[s.id]=0;
      }
      restore();
    }
    function update(patch,broadcast=true){
      const delta={};
      for(const [k,v] of Object.entries(patch||{})){
        if(!/^[a-zA-Z][\w-]{0,63}$/.test(k)||['constructor','prototype'].includes(k))continue;
        record.state[k]=v;
        if(keys.includes(k)&&broadcast&&JSON.stringify(shared.get(k))!==JSON.stringify(v)){shared.set(k,v);delta[k]=v;}
      }
      if(!broadcast)post('setProps',patch);
      if(Object.keys(delta).length)for(const other of active.values())if(other.card!==card)other.receive(delta);
      const test=steps[record.index].check;
      if(test?.key&&Object.hasOwn(patch,test.key))check(record.state[test.key]);
      if(!m.source&&props.stateKey)stage.querySelector('output').textContent=String(record.state[props.stateKey]??'');
    }
    function fallback(){
      clearTimeout(timer);card.dataset.status='error';frame?.remove();frame=null;
      stage.replaceChildren();element('strong','实验未能运行，已显示静态说明。',stage);
      const img=element('img','',stage);img.src=block.snapshot;img.alt=m.title;img.onerror=()=>img.remove();
      element('div',assessing?steps[record.index].instruction:steps[record.index].expectation+'　'+JSON.stringify(record.state).slice(0,200),stage);
    }
    const mode=button('自由探索',header,()=>{free=!free;guide.hidden=free;mode.textContent=free?'引导模式':'自由探索';});
    mode.hidden=assessing;
    const tip=button('给我提示',footer,()=>{if(!hint.textContent)hint.textContent=steps[record.index].hint||'本步骤已完成。';hint.hidden=!hint.hidden;});
    if(steps.length>1)button('下一步',footer,()=>{record.index=(record.index+1)%steps.length;draw();});
    if(!steps[0].check)button('确认观察',footer,()=>check(true));
    button('复位',footer,()=>{
      free=false;guide.hidden=false;mode.textContent='自由探索';
      record=fresh();if(persistent)memory.set(key,record);
      for(const k of keys)shared.delete(k);
      update({...Object.fromEntries(keys.map(k=>[k,null])),...record.state});
      record.done=[];post('reset');start();draw();
    });
    stepSelect.onchange=()=>{record.index=Number(stepSelect.value);draw();};
    function start(){
      clearTimeout(timer);stage.replaceChildren();
      if(!m.source){
        card.dataset.status='ready';
        element('div',props.text||'',stage);if(props.stateKey)element('output',String(record.state[props.stateKey]??''),stage);
        if(m.kind==='quiz')for(const [index,choice] of props.choices.entries()){
          const option=button(String(choice),stage,()=>{
            record.selected.set(steps[record.index].id,index);
            check(choice);
          });
          option.setAttribute('aria-pressed','false');
        }
        return;
      }
      card.dataset.status='loading';frame=document.createElement('iframe');
      frame.title=m.accessibility?.label||m.title;frame.setAttribute('sandbox','allow-scripts');
      frame.src='modules/'+m.id+'/index.html';stage.append(frame);
      timer=setTimeout(fallback,5000);
    }
    active.set(card,{card,receive(delta){
      const patch=Object.fromEntries(Object.entries(delta).filter(([k])=>keys.includes(k)));
      if(Object.keys(patch).length)update(patch,false);
    },dispose(){clearTimeout(timer);card.remove();},message(source,msg){
      if(!frame||source!==frame.contentWindow||msg.moduleId!==m.id)return;
      const p=msg.payload;
      switch(msg.type){
        case 'ready':post('init',{props,state:record.state});break;
        case 'mounted':clearTimeout(timer);card.dataset.status='ready';draw();break;
        case 'state-changed':if(p&&typeof p==='object'&&!Array.isArray(p))update(p);break;
        case 'step-changed':{const i=steps.findIndex(s=>s.id===(p?.id||p));if(i>=0&&record.index!==i){record.index=i;draw();}break;}
        case 'check-result':check(p?.value??p);break;
        case 'error':case 'fallback':fallback();break;
      }
    }});
    start();draw();
  }
  window.addEventListener('message',event=>{
    const msg=event.data;
    if(msg?.source!=='workshop-module')return;
    try{if(new TextEncoder().encode(JSON.stringify(msg)).length>16384)return;}catch{return;}
    for(const item of active.values())item.message(event.source,msg);
  });
  function syncVisibility(section){
    const hidden=new Set([...section.querySelectorAll('[data-complete="false"]')].map(c=>c.dataset.conceal).filter(Boolean));
    for(const card of section.querySelectorAll('.module-card')){
      card.classList.toggle('awaiting-answer',hidden.has(card.dataset.module)&&!card.dataset.complete);
    }
  }
  window.mountModules=section=>{
    for(const item of active.values())item.dispose();
    active.clear();
    const slide=library.pages[section.id];
    if(slide)for(const block of slide.blocks)mount(section,block,slide.flow||{});
    syncVisibility(section);
  };
})();
