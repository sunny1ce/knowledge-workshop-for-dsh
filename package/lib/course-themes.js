import {slidePalette} from './slide-design.js';
export const courseThemes=Object.freeze([
 {id:'academic',name:'学术简洁'}, {id:'bright',name:'明亮投屏'}, {id:'dark',name:'深色实验'}
]);
export function coursePalette(theme='academic'){
 const base={...slidePalette,secondary:'354963',relation:'5376A5',code:'182F54'};
 if(theme==='bright')return{...base,paper:'FFFFFF',ink:'101828',muted:'475467',wash:'F2F6FD',mint:'EDF8F2',line:'B8C7DC',accent:'145FC3'};
 if(theme==='dark')return{...base,paper:'111827',ink:'F3F4F6',muted:'CBD5E1',wash:'1E293B',mint:'183A33',white:'1B2638',line:'64748B',accent:'93C5FD',secondary:'E2E8F0',relation:'93B4DE',code:'E2E8F0'};
 return base;
}
/** Appended before explicit course CSS; geometry and independent demo sources stay intact. */
export function courseThemeCss(appearance){
 if(!appearance)return'';
 const p=coursePalette(appearance.theme),c=key=>'#'+p[key];
 return `\n/* Course theme: ${appearance.theme} */
 :root{color-scheme:${appearance.theme==='dark'?'dark':'light'};--paper:${c('paper')};--ink:${c('ink')};--teal:${c('accent')};--muted:${c('muted')};--line:${c('line')};--accent:${c('accent')};background:${c('paper')};color:${c('ink')}}
 body,.course-slide{background:${c('paper')};color:${c('ink')}}
 .course-slide h1,.course-slide h2,.notes h1,.notes h2,.notes>header h1{color:${c('ink')}}
 .topline,.slide-meta,.notes-meta,.muted{color:${c('muted')}}a{color:${c('accent')}}
 .notes-page,.outline,.slide-controls{background:${c('paper')};color:${c('ink')};border-color:${c('line')}}
 .outline th,.slide-controls select,.slide-demo{background:${c('wash')};color:${c('ink')}}
 .slide-controls output,#presentation-status{color:${c('muted')}}
 .course-slide{border-color:${c('line')}}.course-slide.slide-cover{background:${c('wash')}}
 .slide-visual,.course-slide .visual-box h2,.notes-teaching h3,.notes-teaching .prose{color:${c('ink')}}
 .visual-scene>svg{stroke:${c('relation')}}
 .visual-box,.visual-code{background:${c('wash')};border-color:${c('line')}}
 .visual-box p,.visual-code figcaption{color:${c('secondary')}}
 .visual-comparison .visual-box:last-child,.notes-demo{background:${c('mint')};border-color:${c('line')}}
 .visual-derivation .visual-box{background:transparent}.visual-sequence .visual-message,.visual-graph .graph-edge-label{background:${c('paper')};color:${c('muted')}}
 .visual-code code{color:${c('code')}}
 .visual-matrix .matrix-table td{background:${c('white')};color:${c('ink')};border-color:${c('line')}}
 .visual-matrix .matrix-table .is-emphasized{background:${c('mint')};border-color:${c('accent')}}
 .graph-relations p,.visual-matrix .matrix-table th,.visual-matrix figcaption,.notes-teaching h4,.notes-teaching .teaching-notes .prose{color:${c('muted')}}
 select,button{background:${c('white')};color:${c('ink')}}
 @media print{:root,body,.course-slide,.notes-page,.notes-demo,.visual-box,.visual-code,.visual-matrix .matrix-table td{background:#fff;color:#15191f}.course-slide h1,.course-slide h2,.notes h1,.notes h2,.notes>header h1,.notes-teaching .prose,.notes-teaching h3,.notes-teaching h4,.visual-box p,.visual-code code{color:#15191f}}
 `;
}
