(function(){
  'use strict';
  var model=window.IdentityTeaching,$=function(id){return document.getElementById(id);};
  var steps=[],index=0,timer=null,scene,camera,renderer,controls,meshes=[],lines=[],labels=[],raf,forced=false,mode2d=false;
  var reduced=window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  function config(){return{role:$('role').value,operation:$('operation').value,authenticated:$('authenticated').checked,networkAllowed:$('network').checked};}
  function select(id){var n=model.nodes.find(function(n){return n.id===id;});$('object').value=id;$('object-title').textContent=n.name;$('object-description').textContent=n.description;}
  model.nodes.forEach(function(n){var option=document.createElement('option');option.value=n.id;option.textContent=n.name;$('object').append(option);var b=document.createElement('button');b.textContent=n.name;b.dataset.node=n.id;b.onclick=function(){select(n.id);};$('fallback').append(b);});
  function stop(){clearInterval(timer);timer=null;$('play').textContent='播放';$('play').setAttribute('aria-pressed','false');}
  function render(){var step=steps[index];$('result').textContent=step.text;$('progress').textContent=(index+1)+' / '+steps.length;$('previous').disabled=index===0;$('next').disabled=index===steps.length-1;select(step.node);
    Array.from($('fallback').children).forEach(function(b){b.classList.toggle('active',b.dataset.node===step.node);b.classList.toggle('denied',b.dataset.node===step.node&&step.state==='deny');});
    meshes.forEach(function(m,i){var visited=steps.slice(0,index+1).find(function(s){return s.node===model.nodes[i].id;});m.material.color.set(!visited?0xb5c6ac:visited.state==='deny'?0xba553b:0x267b61);m.scale.setScalar(model.nodes[i].id===step.node?1.2:1);});
    lines.forEach(function(l,i){l.material.color.set(i<index?0x267b61:0xbdc9ae);});
  }
  function recalc(){stop();steps=model.trace(config());index=0;render();}
  ['role','operation','authenticated','network'].forEach(function(id){$(id).onchange=recalc;});
  $('object').onchange=function(){select(this.value);};
  $('next').onclick=function(){stop();index=Math.min(steps.length-1,index+1);render();};
  $('previous').onclick=function(){stop();index=Math.max(0,index-1);render();};
  $('reset').onclick=recalc;
  $('play').onclick=function(){if(timer){stop();return;}if(index===steps.length-1)index=0;render();$('play').textContent='暂停';$('play').setAttribute('aria-pressed','true');timer=setInterval(function(){index++;if(index>=steps.length-1){index=steps.length-1;stop();}render();},reduced?1400:950);};
  function fallback(reason){forced=!!reason;mode2d=true;$('scene').hidden=true;$('labels').hidden=true;$('fallback').hidden=false;$('toggle-2d').setAttribute('aria-pressed','true');$('toggle-2d').textContent=forced?'二维备用视图':'返回三维';$('toggle-2d').disabled=forced;$('renderer-note').textContent=reason?'3D不可用，二维使用相同决策模型：'+reason:'二维视图与三维使用同一组身份、授权与网络策略。';}
  $('toggle-2d').onclick=function(){if(forced)return;if(!mode2d)fallback('');else{mode2d=false;$('scene').hidden=false;$('labels').hidden=false;$('fallback').hidden=true;this.textContent='二维视图';this.setAttribute('aria-pressed','false');resize();}};
  function resetCamera(){if(!camera)return;camera.position.set(13,16,23);controls.target.set(0,0,0);controls.update();}
  $('reset-camera').onclick=resetCamera;$('view-top').onclick=function(){if(camera){camera.position.set(0,28,0.01);controls.target.set(0,0,0);controls.update();}};
  function resize(){if(!renderer)return;var r=$('stage').getBoundingClientRect();if(!r.width||!r.height)return;renderer.setSize(r.width,r.height,false);camera.aspect=r.width/r.height;camera.updateProjectionMatrix();}
  recalc();
  try{
    var engine=window.Teaching3D;if(!engine)throw Error('引擎未加载');var T=engine.THREE;
    scene=new T.Scene();scene.background=new T.Color(0xeff2e6);camera=new T.PerspectiveCamera(42,1,0.1,100);renderer=new T.WebGLRenderer({canvas:$('scene'),antialias:true});renderer.setPixelRatio(Math.min(devicePixelRatio||1,2));
    controls=new engine.OrbitControls(camera,$('scene'));controls.enableDamping=!reduced;controls.minDistance=10;controls.maxDistance=45;controls.maxPolarAngle=Math.PI*.49;resetCamera();
    scene.add(new T.HemisphereLight(0xffffff,0x567652,2.8));var light=new T.DirectionalLight(0xffffff,2);light.position.set(4,12,8);scene.add(light);var grid=new T.GridHelper(26,26,0xb6c9a6,0xd8e1cc);grid.position.y=-1.5;scene.add(grid);
    model.nodes.forEach(function(n){var m=new T.Mesh(new T.IcosahedronGeometry(1,1),new T.MeshStandardMaterial({color:0x267b61,roughness:.6}));m.position.set(n.position[0],n.position[1],n.position[2]);m.userData.id=n.id;meshes.push(m);scene.add(m);var span=document.createElement('span');span.textContent=n.name;$('labels').append(span);labels.push(span);});
    for(var i=0;i<meshes.length-1;i++){var a=meshes[i].position,b=meshes[i+1].position,v=new T.Vector3().subVectors(b,a);var l=new T.Mesh(new T.CylinderGeometry(.07,.07,v.length(),8),new T.MeshStandardMaterial({color:0xbdc9ae}));l.position.copy(a).add(b).multiplyScalar(.5);l.quaternion.setFromUnitVectors(new T.Vector3(0,1,0),v.normalize());scene.add(l);lines.push(l);}
    var raycaster=new T.Raycaster(),pointer=new T.Vector2(),down;
    $('scene').addEventListener('pointerdown',function(e){down=[e.clientX,e.clientY];});
    $('scene').addEventListener('pointerup',function(e){if(!down||Math.hypot(e.clientX-down[0],e.clientY-down[1])>6)return;var r=$('scene').getBoundingClientRect();pointer.set((e.clientX-r.left)/r.width*2-1,-(e.clientY-r.top)/r.height*2+1);raycaster.setFromCamera(pointer,camera);var hit=raycaster.intersectObjects(meshes)[0];if(hit)select(hit.object.userData.id);});
    $('scene').addEventListener('webglcontextlost',function(e){e.preventDefault();fallback('WebGL上下文已丢失');});
    var observer=new ResizeObserver(resize);observer.observe($('stage'));resize();render();$('renderer-note').textContent='真实 WebGL · 拖动旋转、滚轮缩放、点击对象；按步骤查看决策。';
    function loop(){raf=requestAnimationFrame(loop);if(mode2d||document.hidden)return;controls.update();renderer.render(scene,camera);var r=$('stage').getBoundingClientRect();meshes.forEach(function(m,i){var p=m.position.clone();p.y+=1.5;p.project(camera);labels[i].style.left=(p.x*.5+.5)*r.width+'px';labels[i].style.top=(-p.y*.5+.5)*r.height+'px';});}loop();
    window.addEventListener('pagehide',function(){stop();cancelAnimationFrame(raf);observer.disconnect();controls.dispose();scene.traverse(function(o){o.geometry?.dispose();if(o.material)o.material.dispose();});renderer.dispose();},{once:true});
  }catch(e){fallback(e.message);}
})();
