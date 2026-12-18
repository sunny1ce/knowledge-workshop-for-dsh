import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const bad = message => Object.assign(new Error(message), { status: 400 });
export async function extractMaterial(data) {
  if (typeof data.name !== 'string' || data.name.length > 240 || /[\x00-\x1f]/.test(data.name)) throw bad('参考文件名无效。');
  const ext = data.name.split('.').at(-1).toLowerCase();
  if (['txt', 'md', 'json', 'html', 'htm'].includes(ext)) {
    if (typeof data.text !== 'string' || data.text.length > 4000000 || data.text.includes('\0')) throw bad('文本资料最大4MB，不能包含空字符。');
    return { text: data.text, kind: 'text', extension: ext, mime: 'text/plain' };
  }
  if (typeof data.base64 !== 'string' || data.base64.length > 11000000 || !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(data.base64)) throw bad('二进制资料编码无效或超过8MB。');
  const buffer = Buffer.from(data.base64, 'base64');
  if (!buffer.length || buffer.length > 8000000) throw bad('二进制资料最大8MB。');
  if (['png', 'jpg', 'jpeg', 'webp'].includes(ext)) {
    const { imageSize } = require('image-size');
    let size; try { size = imageSize(buffer); } catch { throw bad('图片内容无法识别。'); }
    const expected = ext === 'jpg' ? 'jpeg' : ext;
    if (size.type !== expected || !size.width || !size.height || size.width * size.height > 20000000) throw bad('图片内容与扩展名不匹配，或超过2000万像素。');
    try { const { loadImage } = await import('@napi-rs/canvas'); const decoded = await loadImage(buffer); if (decoded.width !== size.width || decoded.height !== size.height) throw new Error('dimension mismatch'); }
    catch { throw bad('图片无法完整解码，可能损坏。'); }
    const caption = data.caption ?? '';
    if (typeof caption !== 'string' || caption.length > 3000) throw bad('图片说明最多3000字。');
    return { buffer, kind: 'image', extension: ext, mime: `image/${expected}`, width: size.width, height: size.height, text: caption.trim() };
  }
  if (ext === 'pdf') {
    if (!buffer.subarray(0, 8).toString('ascii').startsWith('%PDF-')) throw bad('PDF 内容格式无效。');
    const { getDocument } = await import('pdfjs-dist/legacy/build/pdf.mjs');
    const task = getDocument({ data: new Uint8Array(buffer), isEvalSupported: false, useSystemFonts: false, verbosity: 0 });
    let pdf;
    try {
      pdf = await task.promise;
      if (pdf.numPages > 80) throw bad('一次最多导入80页PDF，请拆分资料。');
      const pages = [];
      let characters = 0;
      for (let i = 1; i <= pdf.numPages; i++) {
        const page = await pdf.getPage(i), content = await page.getTextContent();
        const line = content.items.map(item => item.str || '').join(' ');
        characters += line.length;
        if (characters > 400000) throw bad('提取正文超过40万字，请拆分资料。');
        pages.push(`[第 ${i} 页]\n${line}`); page.cleanup();
      }
      if (characters < 5) throw bad('PDF没有可提取文字，可能为扫描件。请提供OCR文字或页面图片，本次未完成识别。');
      return { text: pages.join('\n\n'), kind: 'document', extension: 'txt', mime: 'text/plain', pages: pdf.numPages, extraction: 'PDF文本层，未识别扫描图或公式图像' };
    } catch (error) { throw bad(error.status ? error.message : 'PDF提取失败，请检查加密、损坏或不支持的内容。'); }
    finally { await task.destroy(); }
  }
  if (ext === 'docx') {
    const { default: JSZip } = await import('jszip');
    const zip = await JSZip.loadAsync(buffer).catch(() => { throw bad('Word文件格式无效。'); });
    const entries = Object.values(zip.files);
    if (entries.length > 3000 || entries.some(file => (file._data?.uncompressedSize || 0) > 8000000) || entries.reduce((sum, file) => sum + (file._data?.uncompressedSize || 0), 0) > 30000000) throw bad('Word展开内容过大。');
    const mammoth = await import('mammoth');
    let result;
    try { result = await mammoth.extractRawText({ buffer }); }
    catch { throw bad('Word正文提取失败，请检查文件是否损坏或为有效DOCX文档。'); }
    if (!result.value.trim() || result.value.length > 400000) throw bad('Word正文为空或超过40万字。');
    return { text: result.value, kind: 'document', extension: 'txt', mime: 'text/plain', extraction: 'Word正文，不包含嵌入图片内容' };
  }
  throw bad('支持 TXT、MD、HTML、JSON、PDF、DOCX、PNG、JPEG、WebP。音视频请提供转写稿。');
}
