import {Marked} from 'marked';
import DOMPurify from 'dompurify';

const escapeText=value=>String(value??'').replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
const markdown=new Marked({
  gfm:true,
  breaks:false,
  renderer:{
    // HTML is frequently the subject of a security lesson, never an instruction to the chat UI.
    html:token=>escapeText(token.text),
    image:token=>escapeText(token.text||'图片'),
    checkbox:token=>token.checked?'☑ ':'☐ '
  }
});

/** Display-only: never rewrite the stored teacher/agent text or load referenced images. */
export function renderAssistantMarkdown(value){
  const text=String(value??'');
  try{
    const clean=DOMPurify.sanitize(markdown.parse(text),{
      ALLOWED_TAGS:['p','br','h1','h2','h3','h4','h5','h6','strong','em','del','ul','ol','li','blockquote','pre','code','hr','a','table','thead','tbody','tr','th','td'],
      ALLOWED_ATTR:['href','title','start','align'],
      ADD_URI_SAFE_ATTR:['start','align'],
      ALLOW_DATA_ATTR:false,
      ALLOW_ARIA_ATTR:false,
      ALLOWED_URI_REGEXP:/^(?:https?:|mailto:)/i,
      RETURN_DOM_FRAGMENT:true
    });
    for(const link of clean.querySelectorAll('a')){
      const href=link.getAttribute('href')||'';
      let safe=false;
      try{safe=/^(?:https?:|mailto:)$/i.test(new URL(href).protocol);}catch{}
      if(!safe){link.replaceWith(...link.childNodes);continue;}
      link.target='_blank';link.rel='noopener noreferrer';link.referrerPolicy='no-referrer';
    }
    for(const table of clean.querySelectorAll('table')){
      const container=document.createElement('div');container.className='markdown-table';
      container.tabIndex=0;container.setAttribute('role','region');container.setAttribute('aria-label','表格，可横向滚动');
      table.replaceWith(container);container.append(table);
    }
    for(const code of clean.querySelectorAll('pre')){code.tabIndex=0;code.setAttribute('aria-label','代码，可横向滚动');}
    const container=document.createElement('div');container.append(clean);return container.innerHTML;
  }catch{
    // Incomplete streaming syntax or an unavailable sanitizer must fail back to readable text.
    return '<p>'+escapeText(text).replace(/\n/g,'<br>')+'</p>';
  }
}
