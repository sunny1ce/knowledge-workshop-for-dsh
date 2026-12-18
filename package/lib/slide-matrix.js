/** Row/column order is source data, never inferred or transposed by rendering. */
export function matrixScene(visual){
 const boxes=[],header=.6,rowHead=2,cellW=(12-rowHead)/visual.columns.length,cellH=(3.8-header)/visual.rows.length;
 const emphasized=new Set((visual.highlights||[]).map(cell=>`${cell.row}/${cell.column}`));
 visual.columns.forEach((label,column)=>boxes.push({kind:'column',column,label,x:rowHead+column*cellW,y:0,w:cellW,h:header}));
 visual.rows.forEach((label,row)=>{
  boxes.push({kind:'row',row,label,x:0,y:header+row*cellH,w:rowHead,h:cellH});
  visual.cells[row].forEach((label,column)=>boxes.push({kind:'cell',row,column,label,x:rowHead+column*cellW,y:header+row*cellH,w:cellW,h:cellH,emphasized:emphasized.has(`${row}/${column}`)}));
 });
 return{boxes};
}
export function validateMatrix(visual){
 if(visual.cells.length!==visual.rows.length||visual.cells.some(row=>row.length!==visual.columns.length))throw Error('矩阵行列标签与单元格数量不一致；不会自动转置、补值或删除元素。');
 const seen=new Set();
 for(const cell of visual.highlights||[]){
  if(cell.row>=visual.rows.length||cell.column>=visual.columns.length)throw Error('矩阵突出位置超出当前行列范围。');
  const key=`${cell.row}/${cell.column}`;if(seen.has(key))throw Error('矩阵突出位置重复。');seen.add(key);
 }
}
