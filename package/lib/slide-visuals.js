import {escapeHtml as e} from './html.js';
import {visualScene,visualLabels} from './slide-design.js';
import {graphScene} from './slide-graph.js';
const field=(index,path)=>` data-course-field="slides[${index}].visual.${path}"`;
const position=box=>`style="--vx:${box.x/12*100}%;--vy:${box.y/3.8*100}%;--vw:${box.w/12*100}%;--vh:${box.h/3.8*100}%"`;
function renderLines(lines){return lines.map(line=>{const x=line.x2-line.x1,y=line.y2-line.y1,length=Math.hypot(x,y),ux=x/length,uy=y/length;return `<line x1="${line.x1}" y1="${line.y1}" x2="${line.x2}" y2="${line.y2}"/>`+(line.arrow?`<path d="M ${line.x2-ux*.12-uy*.08} ${line.y2-uy*.12+ux*.08} L ${line.x2} ${line.y2} L ${line.x2-ux*.12+uy*.08} ${line.y2-uy*.12-ux*.08}"/>`:'');}).join('');}
function renderGraph(visual,index,notes){
 const names=new Map(visual.nodes.map(node=>[node.id,node.label]));
 const nodeList=`<ul class="graph-node-list">${visual.nodes.map((node,i)=>`<li><strong${field(index,`nodes[${i}].label`)}>${e(node.label)}</strong></li>`).join('')}</ul>`;
 const edgeList=`<ol class="graph-relations">${visual.edges.map((edge,i)=>`<li><span>${e(names.get(edge.from))} ${edge.directed===false?'—':'→'} ${e(names.get(edge.to))}</span>${edge.label?`<p${field(index,`edges[${i}].label`)}>${e(edge.label)}</p>`:''}</li>`).join('')}</ol>`;
 if(notes)return `<section class="notes-graph" data-visual="graph"><h3>节点与连接关系</h3>${nodeList}${edgeList}</section>`;
 const scene=graphScene(visual);
 const nodes=scene.nodes.map(node=>`<div class="visual-box graph-node" ${position(node)}><h2 id="graph-node-${index}-${node.index}"${field(index,`nodes[${node.index}].label`)}>${e(node.label)}</h2></div>`).join('');
 const labels=scene.labels.map(label=>`<p class="visual-box graph-edge-label" id="graph-edge-${index}-${label.index}" ${position(label)}${field(index,`edges[${label.index}].label`)}>${e(label.label)}</p>`).join('');
 return `<figure class="slide-visual visual-graph" data-visual="graph" aria-label="节点关系图"><div class="visual-scene graph-scene"><svg viewBox="0 0 12 3.8" preserveAspectRatio="none" aria-hidden="true">${renderLines(scene.lines)}</svg>${nodes}${labels}</div><div class="graph-compact"><h2>节点</h2>${nodeList}<h2>连接关系</h2>${edgeList}</div></figure>`;
}
function renderMatrix(visual,index){
 const emphasis=new Set((visual.highlights||[]).map(cell=>`${cell.row}/${cell.column}`));
 return `<figure class="slide-visual visual-matrix" data-visual="matrix" aria-label="矩阵"><table class="matrix-table"><colgroup><col style="width:16.67%">${visual.columns.map(()=>'<col>').join('')}</colgroup><thead><tr><th aria-label="行与列"></th>${visual.columns.map((label,column)=>`<th scope="col" id="matrix-column-${index}-${column}"${field(index,`columns[${column}]`)}>${e(label)}</th>`).join('')}</tr></thead><tbody>${visual.rows.map((label,row)=>`<tr><th scope="row" id="matrix-row-${index}-${row}"${field(index,`rows[${row}]`)}>${e(label)}</th>${visual.cells[row].map((value,column)=>`<td class="matrix-cell${emphasis.has(`${row}/${column}`)?' is-emphasized':''}"${emphasis.has(`${row}/${column}`)?` data-emphasized="true" aria-label="${e(visual.rows[row]+'，'+visual.columns[column]+'，'+value+'，重点')}"`:''} id="matrix-cell-${index}-${row}-${column}"${field(index,`cells[${row}][${column}]`)}>${e(value)}</td>`).join('')}</tr>`).join('')}</tbody></table>${emphasis.size?'<figcaption>加粗边框标出本页重点单元格。</figcaption>':''}</figure>`;
}
export function renderVisual(visual,index,{notes=false}={}){
 if(!visual)return'';
 if(visual.type==='graph')return renderGraph(visual,index,notes);
 if(visual.type==='matrix')return renderMatrix(visual,index);
 if(visual.type==='code')return `<figure class="slide-visual visual-code" data-visual="code" aria-label="代码示例"><figcaption>${e(visual.language||'代码示例')}</figcaption><pre><code${field(index,'code')}>${e(visual.code)}</code></pre></figure>`;
 if(notes)return `<dl class="notes-visual" data-visual="${visual.type}">${visual.items.map((item,i)=>`<dt${field(index,`items[${i}].label`)}>${e(item.label)}</dt>${item.from?`<dd>${e(item.from)} → ${e(item.to)}</dd>`:''}<dd${field(index,`items[${i}].detail`)}>${e(item.detail)}</dd>`).join('')}</dl>`;
 const scene=visualScene(visual);
 const arrows=renderLines(scene.lines);
 const boxes=scene.boxes.map(box=>{
  const item=visual.items[box.index];
  return `<div class="visual-box${box.actor?' visual-actor':''}${box.message?' visual-message':''}" style="--vx:${box.x/12*100}%;--vy:${box.y/3.8*100}%;--vw:${box.w/12*100}%;--vh:${box.h/3.8*100}%">${box.actor?`<strong>${e(box.label)}</strong>`:`${item.from?`<span class="message-route">${e(item.from)} → ${e(item.to)}</span>`:''}<h2${field(index,`items[${box.index}].label`)}>${e(item.label)}</h2><p${field(index,`items[${box.index}].detail`)}>${e(item.detail)}</p>`}</div>`;
 }).join('');
 return `<figure class="slide-visual visual-${visual.type}" data-visual="${visual.type}" aria-label="${visualLabels[visual.type]}"><div class="visual-scene"><svg viewBox="0 0 12 3.8" preserveAspectRatio="none" aria-hidden="true">${arrows}</svg>${boxes}</div></figure>`;
}
