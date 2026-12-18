import {mappedSlide} from './mapped-slides.js';
import {resolveSlideTokens} from './slide-template.js';
import pptxgen from 'pptxgenjs';
import { demoHref } from './demo-path.js';
import {slidePalette as designPalette} from './slide-design.js';
import {drawVisual,fontFor} from './slide-pptx.js';
import {teachingText} from './teaching-script.js';


const palette = {...designPalette,teal:designPalette.accent};
const labels = { intro: '问题导入', content: '讲授', demo: '课堂演示', quiz: '随堂检验', summary: '总结' };

// Reserve space using conservative CJK line widths before writing the PPTX.
// PowerPoint's normAutofit is applied inconsistently until text is edited.

function makeText(palette) { return function text(slide, content, x, y, w, h, options = {}) {
  slide.addText(content, {
    x, y, w, h, fontFace: 'Microsoft YaHei', fontSize: 22,
    color: palette.ink, margin: 0, breakLine: false, valign: 'mid',
    ...options
  });
};}

function frame(pptx, course, number, total, palette) {
  const text=makeText(palette);
  const slide = pptx.addSlide();
  slide.background = { color: palette.paper };
  slide.addShape(pptx.ShapeType.line, {
    x: .65, y: .83, w: 12.03, h: 0,
    line: { color: palette.line, width: 1 }
  });
  text(slide, course.title, .65, .3, 10.8, .35, { fontSize: 12, color: palette.muted });
  text(slide, `${number} / ${total}`, 11.6, 6.95, 1, .25, { fontSize: 11, align: 'right', color: palette.muted });
  return slide;
}

export async function writeSlides(course, filePath) {
  const colors=resolveSlideTokens(course);
  const palette={...colors,teal:colors.accent},text=makeText(palette);
  const pptx = new pptxgen();
  pptx.layout = 'LAYOUT_WIDE';
  pptx.author = '知识点工坊';
  pptx.subject = course.audience;
  pptx.title = course.title;
  pptx.lang = 'zh-CN';
  pptx.theme = { headFontFace: 'Microsoft YaHei', bodyFontFace: 'Microsoft YaHei', lang: 'zh-CN' };
  const total = course.slides.length + 1;
  if(course.templateRef){
    pptx.defineLayout({name:'School',width:colors.width,height:colors.height});
    pptx.layout='School';pptx.theme={headFontFace:colors.headingFont,bodyFontFace:colors.bodyFont,lang:'zh-CN'};
    mappedSlide(pptx,course,{title:course.title,cover:true},1);
  }else{
  const cover = frame(pptx, course, 1, total,palette);
  text(cover, course.title, .8, 1.05, 11.6, 1.4, {
    fontSize: fontFor(course.title, 11.6, 1.4, 36), bold: true
  });
  const subtitle = `${course.audience}  /  ${course.durationMinutes} 分钟`;
  text(cover, subtitle, .8, 2.6, 11.6, .45, {
    fontSize: fontFor(subtitle, 11.6, .45, 18, 12), color: palette.muted
  });
  text(cover, '本节学习目标', .8, 3.4, 11.5, .5, { fontSize: 20, bold: true, color: palette.teal });
  const goalHeight = 2.2 / course.objectives.length;
  for (const [index, goal] of course.objectives.entries()) {
    text(cover, goal, .8, 4.05 + index * goalHeight, 11.5, goalHeight, {
      fontSize: fontFor(goal, 11.5, goalHeight, 21), valign: 'top'
    });
  }
  cover.addNotes(`学生基础：${course.prerequisites}\n学习目标：\n${course.objectives.join('\n')}\n开场与第一页导入合并使用。`);
  }
  for (const [index, item] of course.slides.entries()) {
    if(course.templateRef||item.blocks){mappedSlide(pptx,course,item,index+2);continue;}
    const slide = frame(pptx, course, index + 2, total,palette);
    text(slide, item.title, .8, .95, 11.6, item.visual?.6:1.2, {
      fontSize: fontFor(item.title, 11.6, item.visual?.6:1.2, 30), bold: true
    });
    text(slide, `${labels[item.kind]}  /  ${item.minutes} 分钟`, .8, item.visual?6.9:2.25, item.visual?8:11.6, .3, {
      fontSize: 15, color: palette.teal
    });
    if(item.visual)drawVisual(pptx,slide,item.visual,palette);
    const bulletHeight = (item.visual ? 1.08 : 3.2 - .16 * (item.bullets.length - 1)) / Math.max(1,item.bullets.length);
    for (const [bulletIndex, bullet] of item.bullets.entries()) {
      text(slide, bullet, .85, (item.visual?5.75:3) + bulletIndex * (bulletHeight + (item.visual?0:.16)), 11.2, bulletHeight, {
        fontSize: fontFor(bullet, 10.85, bulletHeight, item.visual?18:23),
        bullet: { indent: 20 }, hanging: 5, valign: 'top'
      });
    }
    let notes = teachingText(item);
    if (item.demoId) {
      const demo = course.demos.find(entry => entry.id === item.demoId);
      text(slide, '打开课堂演示', item.visual?8.8:.85, item.visual?6.85:6.5, item.visual?2.6:3.8, .35, {
        fontSize: 16, color: palette.teal, underline: true,
        hyperlink: { url: demoHref(demo), tooltip: demo.title }
      });
      notes += `\n\n演示 ${demo.id}：${demoHref(demo)}\n操作：\n${demo.steps.join('\n')}\n预期：${demo.expectedResult}\n讲解：${demo.explanation}`;
    }
    if(notes.trim())slide.addNotes(notes.trim());
  }
  await pptx.writeFile({ fileName: filePath });
}
