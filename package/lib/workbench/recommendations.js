import { selectKnowledge } from './knowledge.js';
export function recommend(course) {
  const brief = course.brief || {};
  const text = [course.title, brief.objectives, brief.prerequisites].join(' ');
  const areas = selectKnowledge(text);
  const latest = course.versions?.at(-1);
  const constrained = /离线|低配|旧|普通|手机/.test(brief.equipment || '');
  const review = latest?.review;
  const suggestions = areas.map(area => ({ title: `${area.title}的先修与学习路径`, reason: `依据课程主题与教学目标：先修 ${area.prerequisites.join('、')}。`, prompt: `请根据本课教学要求，为“${area.title}”设计先修诊断、机制讲解、学生操作与迁移评价，重点关注：${area.focus}` }));
  if (/AES|密码|加密|哈希/i.test(text)) suggestions.push({ title: '算法向量与反例', reason: '密码学结果需要可复核证据，不能把动画效果当作安全证明。', prompt: '请为本课补充已知向量、边界输入和反例，分别解释真实计算、教学参数和生产安全条件，优先复用现有演示。' });
  if (/权限|认证|授权|零信任|身份|访问控制/i.test(text)) suggestions.push({ title: '3D 最小权限实验', sample: 'identity', reason: '通过身份、授权与网络规则三道检查，比较允许与拒绝路径。', prompt: '请按本课目标分析3D最小权限实验，安排认证、角色授权和网络分区的对照操作，并给出评价问题。' });
  else suggestions.push({ title: '网络与分层实验', sample: /协议|TCP|封装/i.test(text) ? 'layers' : 'network', reason: '复用现有离线实验，先验证知识机制，再扩展表现形式。', prompt: '请根据本课目标选择适合的网络、分层或时序实验，说明学生操作和预期观察。' });
  if (constrained) suggestions.push({ title: '普通设备授课方案', reason: `依据授课环境：${brief.equipment}`, prompt: '请检查本课在普通或离线设备上的运行条件，保留可操作二维视图、低动画模式和清晰解释，避免不必要的大模型或远程资源。' });
  if (review && Math.min(review.accuracy, review.pedagogy, review.usability) <= 3) suggestions.unshift({ title: '优先处理教师反馈', reason: `本版评分较低；意见：${review.comment.slice(0, 160) || '需要补充证据与教学适配'}`, prompt: `请按最近版本的教师评价优先修订，先列出对应问题和可验证改动，不重做已确认内容。反馈：${review.comment}` });
  return { suggestions: suggestions.slice(0, 6), basedOn: ['课程主题', '已保存教学要求', ...(review ? ['最新版本教师评价'] : [])], note: '规则推荐，未推断个人能力或学习成绩。' };
}
