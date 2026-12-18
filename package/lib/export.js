import {writeModules,moduleNotes} from './module-runtime.js';
import {assertInline} from './module-contract.js';
import { mkdir, readFile, writeFile, rename, rm } from 'node:fs/promises';
import { resolve, join, dirname } from 'node:path';
import { randomUUID } from 'node:crypto';
import { validateCourse } from './course.js';
import { writeSlides } from './slides.js';
import { renderDemo } from './demo.js';
import { escapeHtml as e, pageDocument } from './html.js';
import { demoHref } from './demo-path.js';
import { checkCourse } from './demo-check.js';
import { renderNotes, renderPresentation } from './course-pages.js';
import JSZip from 'jszip';
import {assessSlideQuality} from './slide-quality.js';
import {teachingText} from './teaching-script.js';
import {courseThemeCss} from './course-themes.js';
import {placeholderIssues} from './teaching-audit.js';

function teachingNotes(course) {
  const sections = course.slides.map((slide, index) => {
    const demo = course.demos.find(item => item.id === slide.demoId);
    const linked = demo ? `\n\n演示入口 [${demo.title}](${demoHref(demo)})\n\n操作步骤\n\n${demo.steps.map(step => '- ' + step).join('\n')}\n\n预期观察\n\n${demo.expectedResult}\n\n${demo.explanation}` : '';
    return `## 第 ${index + 2} 页　${slide.title}（${slide.minutes} 分钟）\n\n${teachingText(slide,{markdown:true})}${linked}${slide.blocks?"\n\n"+moduleNotes(course,slide,index+2):""}`;
  });
  return `# ${course.title} · 教师讲稿\n\n${course.audience}，${course.durationMinutes} 分钟。第 1 页为学习目标封面，与开场合并使用。\n\n学生基础　${course.prerequisites}\n\n${sections.join('\n\n')}`;
}

function courseIndex(course, css) {
  const rows = course.slides.map((slide, index) => {
    const demo = course.demos.find(item => item.id === slide.demoId);
    return `<tr><td>${index + 2}</td><td>${e(slide.title)}${demo ? ` <a href="${demoHref(demo)}">演示</a>` : ''}</td><td>${slide.minutes} 分钟</td></tr>`;
  }).join('');
  const demos = course.demos.map(demo => `<li><a href="${demoHref(demo)}">${e(demo.title)}</a></li>`).join('');
  return pageDocument(course.title, css, `<main>
    <nav class="topline"><span>知识点工坊</span><span>${e(course.audience)}</span></nav>
    <header><h1>${e(course.title)}</h1><p class="muted">${course.durationMinutes} 分钟 · ${course.slides.length + 1} 页课件</p></header>
    <div class="downloads"><a class="primary-link" href="presentation.html">浏览器放映</a><a href="slides.pptx">可编辑课件</a><a href="teaching-notes.html">教师讲稿</a><a href="course.json">课程源文件</a></div>
    <section class="objectives"><h2 style="margin-top:32px">学习目标</h2><ul>${course.objectives.map(goal => `<li>${e(goal)}</li>`).join('')}</ul></section>
    ${demos ? `<section><h2>课堂演示</h2><ul>${demos}</ul></section>` : ''}
    <table class="outline"><thead><tr><th scope="col">课件页</th><th scope="col">讲授顺序</th><th scope="col">用时</th></tr></thead><tbody>${rows}</tbody></table>
    <footer>单独下载的 PPTX 仅展示静态内容。请解压完整课程包并保留目录结构，通过浏览器放映或课件中的链接打开互动实验。第 1 页为学习目标封面，计入开场用时。</footer>
  </main>`);
}

/** Publish a complete new revision. Existing revisions are never overwritten. */
export async function exportCourse(input, outputRoot) {
  const course = validateCourse(structuredClone(input));
  // Only strip legacy auto-generated answer bullets from the export copy.
  for(const slide of course.slides){
    const block=slide.blocks?.find(b=>b.id==='main');
    if(!block||!slide.id.startsWith('observe-')||slide.bullets.length!==1)continue;
    const m=course.modules.find(m=>m.id===block.moduleId);
    const mode=block.propsOverride?.mode??m.props?.mode;
    if(m.kind!=='quiz'&&!['predict','test'].includes(mode))continue;
    const step=block.stepRange?m.steps.find(s=>s.id===block.stepRange[0]):m.steps[0];
    if(slide.bullets[0]===step.expectation.slice(0,90))slide.bullets=[];
  }
  const guidance = placeholderIssues(course);
  if (guidance.length) throw Object.assign(new Error(guidance.map(issue => issue.message).join('\n')), {status:400});
  assertInline(course.modules);
  const unresolved = course.demos.find(demo => demo.type === 'html' && demo.htmlFile !== undefined);
  if (unresolved) {
    throw new Error(`演示 ${unresolved.id} 的 htmlFile 尚未加载，请先使用 loadCourse(课程文件路径)，或提供内联 html。`);
  }
  const checks = checkCourse(course);
  const slideQuality=assessSlideQuality(course);
  checks.warnings.push(...slideQuality.issues);
  if (!checks.ok) {
    throw new Error('演示检查未通过：\n' + checks.errors.map(issue => `[${issue.demoId}] ${issue.path} ${issue.message}`).join('\n'));
  }
  const root = resolve(outputRoot);
  const revision = new Date().toISOString().replace(/[:.]/g, '-') + '-' + randomUUID();
  const staging = join(root, '.building-' + revision);
  const directory = join(root, revision);
  await mkdir(root, { recursive: true });
  await mkdir(staging);
  try {
    const css = await readFile(new URL('../assets/demo.css', import.meta.url), 'utf8') +
      await readFile(new URL('../assets/course-pages.css', import.meta.url), 'utf8') +
      await readFile(new URL('../assets/slide-visuals.css', import.meta.url), 'utf8') +
      (course.modules?.length?await readFile(new URL('../assets/module.css',import.meta.url),'utf8'):'') +
      (course.appearance||course.browserCss ? '\n/* Course-specific browser styles */\n' + courseThemeCss(course.appearance)+(course.browserCss||'') : '');
    const moduleFiles=[];
    const slideModules=await writeModules(course,staging,moduleFiles);
    await writeSlides(course, join(staging, 'slides.pptx'));
    await writeFile(join(staging, 'course.json'), JSON.stringify(course, null, 2) + '\n');
    await writeFile(join(staging, 'teaching-notes.md'), teachingNotes(course));
    await writeFile(join(staging, 'teaching-notes.html'), renderNotes(course, css));
    await writeFile(join(staging, 'presentation.html'), await renderPresentation(course, css));
    await writeFile(join(staging, 'index.html'), courseIndex(course, css));
    await writeFile(join(staging, 'checks.json'), JSON.stringify(checks, null, 2));
    await writeFile(join(staging, 'slide-quality.json'), JSON.stringify(slideQuality, null, 2));
    const files = [...moduleFiles,'index.html', 'slides.pptx', 'presentation.html', 'teaching-notes.md', 'teaching-notes.html', 'course.json', 'checks.json','slide-quality.json'];
    if (course.demos.length) {
      await writeFile(join(staging, 'demo.html'), await renderDemo(course, css));
      files.push('demo.html');
      const customDemos = course.demos.filter(demo => demo.type === 'html');
      if (customDemos.length) await mkdir(join(staging, 'demos'));
      for (const demo of customDemos) {
        const relativePath = demoHref(demo);
        await mkdir(dirname(join(staging, relativePath)), { recursive: true });
        await writeFile(join(staging, relativePath), demo.html);
        files.push(relativePath);
        for (const resource of demo.resources || []) {
          const resourcePath = `demos/${demo.id}/${resource.path}`;
          await mkdir(dirname(join(staging, resourcePath)), { recursive: true });
          await writeFile(join(staging, resourcePath), Buffer.from(resource.base64, 'base64'));
          files.push(resourcePath);
        }
      }
    }
    files.push('manifest.json');
    await writeFile(join(staging, 'manifest.json'), JSON.stringify({
      courseId: course.id, revision, createdAt: new Date().toISOString(), files,
      formatVersion: 3, slideModules,
      demos: course.demos.map(demo => ({ id: demo.id, type: demo.type, entry: demoHref(demo) }))
    }, null, 2));
    const archive = new JSZip();
    for (const file of files) archive.file(file, await readFile(join(staging, file)));
    await writeFile(join(staging, 'course.zip'), await archive.generateAsync({
      type: 'nodebuffer', compression: 'DEFLATE'
    }));
    await rename(staging, directory);
    return {
      directory, revision, files: [...files, 'course.zip'],
      entry: join(directory, 'index.html'), archive: join(directory, 'course.zip'),
      warnings: checks.warnings
    };
  } catch (error) {
    // This absolute staging path was created by this call beneath the output root.
    await rm(staging, { recursive: true, force: true });
    throw error;
  }
}
