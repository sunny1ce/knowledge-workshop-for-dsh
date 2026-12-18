import {createHash} from 'node:crypto';
import {webTemplate} from './mapped-slides.js';
import {moduleClient,moduleNotes} from './module-runtime.js';
import { escapeHtml as e, pageDocument } from './html.js';
import { demoHref } from './demo-path.js';
import { readFile } from 'node:fs/promises';
import {renderVisual} from './slide-visuals.js';
import {renderTeaching} from './teaching-script.js';

const bulletList = lines => lines.length ? `<ul>${lines.map(line => `<li>${e(line)}</li>`).join('')}</ul>` : '';
const paragraph = content => `<p class="prose">${e(content)}</p>`;

export function renderNotes(course, css) {
  const sections = course.slides.map((slide, index) => {
    const demo = course.demos.find(item => item.id === slide.demoId);
    const experiment = demo ? `<section class="notes-demo"><h3>${e(demo.title)}</h3>
      <a href="${demoHref(demo)}">打开课堂演示</a>
      <ol>${demo.steps.map(step => `<li>${e(step)}</li>`).join('')}</ol>
      <h4>预期观察</h4>${paragraph(demo.expectedResult)}<h4>讲解要点</h4>${paragraph(demo.explanation)}</section>` : '';
    return `<article class="notes-page" id="page-${index + 2}"><div class="notes-meta">课件第 ${index + 2} 页 · ${slide.minutes} 分钟</div>
      <h2>${e(slide.title)}</h2>${bulletList(slide.bullets)}${renderVisual(slide.visual,index,{notes:true})}${renderTeaching(slide,index)}${experiment}${slide.blocks?paragraph(moduleNotes(course,slide,index+2)):""}</article>`;
  }).join('');
  return pageDocument(course.title + ' · 教师讲稿', css, `<main class="notes">
    <nav class="topline"><a href="index.html">返回课程材料</a><button class="print-button" onclick="window.print()">打印讲稿</button></nav>
    <header><h1>${e(course.title)} · 教师讲稿</h1><p>${e(course.audience)}，${course.durationMinutes} 分钟</p></header>
    <section><h2>学生基础</h2>${paragraph(course.prerequisites)}<h2>学习目标</h2>${bulletList(course.objectives)}</section>
    <p class="muted">课件第 1 页为学习目标封面，计入开场。下面页码与 PPTX、浏览器课件一致。</p>${sections}</main>`);
}

export async function renderPresentation(course, css, {rehearsal=false}={}) {
  const pages = [{ title: course.title, bullets: course.objectives, cover: true }, ...course.slides];
  const revision=createHash('sha256').update(JSON.stringify(course)).digest('hex');
  const sections = pages.map((slide, index) => {
    const demo = course.demos.find(item => item.id === slide.demoId);
    if(course.templateRef)return `<section class="course-slide${slide.blocks?' has-modules':''}" id="slide-${index+1}" data-page-key="${e(slide.id||"cover")}" ${slide.stepStart?'data-step-start':''} aria-label="第 ${index+1} 页"${index?' hidden':''}>
      ${webTemplate(course,slide,index+1)}<h1>${e(slide.title)}</h1>
      <div class="mapped-body"><div class="slide-meta">${slide.cover?e(course.audience)+' · '+course.durationMinutes:'第 '+(index+1)+' 页 · '+slide.minutes} 分钟</div>${slide.cover?'<h2>学习目标</h2>':''}${bulletList(slide.bullets)}
      ${demo?'<a class="slide-demo" href="'+demoHref(demo)+'">打开课堂演示</a>':''}</div>
      <div class="mapped-figure">${renderVisual(slide.visual,index-1)}${slide.blocks?'<div class="module-grid"></div>':''}</div></section>`;
    return `<section class="course-slide${slide.blocks?" has-modules":""}${slide.visual?' has-visual':''}${slide.cover?' slide-cover':''}" id="slide-${index + 1}" data-page-key="${e(slide.id||"cover")}" ${slide.stepStart?'data-step-start':''} aria-label="第 ${index + 1} 页"${index ? ' hidden' : ''}>
      <div class="slide-meta">${slide.cover ? `${e(course.audience)} · ${course.durationMinutes} 分钟` : `第 ${index + 1} 页 · ${slide.minutes} 分钟`}</div>
      <h1>${e(slide.title)}</h1>${slide.cover ? '<h2>学习目标</h2>' : ''}${renderVisual(slide.visual,index-1)}${bulletList(slide.bullets)}
      ${slide.blocks?'<div class="module-grid"></div>':''}
      ${demo ? `<a class="slide-demo" href="${demoHref(demo)}">打开课堂演示</a>` : ''}</section>`;
  }).join('');
  const options = pages.map((slide, index) => `<option value="${index + 1}">${index + 1}. ${e(slide.title)}</option>`).join('');
  const client = await readFile(new URL('../assets/presentation-client.js', import.meta.url), 'utf8');
  return pageDocument(course.title + ' · 浏览器放映', css+'\n.presentation[data-booting] #slides,.presentation[data-booting] #slide-select{visibility:hidden!important}', `<main class="presentation" data-booting data-revision="${revision}">
    <nav class="topline">${rehearsal?'<span>试讲预览</span>':'<a href="index.html">返回课程材料</a>'}<button id="fullscreen">全屏放映</button></nav>
    <div id="slides">${sections}</div>
    <nav class="slide-controls" aria-label="放映控制">
      <button id="previous-slide">上一页</button><label for="slide-select">跳转到</label><select id="slide-select">${options}</select>
      <output id="slide-position" aria-live="polite"></output><button id="next-slide">下一页</button>
    </nav><p id="presentation-status" class="muted" role="status">左右方向键翻页，Home / End 跳到首尾页。</p>
  </main>`, (await moduleClient(course))+`<script>${client}</script>`);
}
