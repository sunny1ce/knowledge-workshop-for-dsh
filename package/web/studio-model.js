export const chapters = [
  { id: 'boundary', title: '网络边界', subtitle: '让一次访问，走过真实的策略检查。' },
  { id: 'layers', title: '协议封装', subtitle: '展开每一层，观察数据如何成为一帧。' }
];
export const objects = [
  { id: 'outside', label: '公网客户端', zone: '互联网', detail: '向 DMZ 的 Web 服务发送 HTTPS 请求。公网来源不能直接访问内网数据库。', position: [-4.05, .4, 1.1], color: '#7198ae' },
  { id: 'web', label: 'DMZ Web 服务', zone: 'DMZ', detail: '提供 TCP 443 服务。访问内网数据库时仍需经过内网防火墙，仅开放网站不意味着获得内网权限。', position: [-2.4, .4, -1.2], color: '#61a38a' },
  { id: 'gateway', label: '内网防火墙', zone: '边界', detail: '只在来源、目标与端口匹配允许规则时放行，其余默认拒绝。调整下面的规则后，逐步验证结果。', position: [.2, .4, 0], color: '#c18753' },
  { id: 'database', label: '内网数据库', zone: '内网', detail: '提供 TCP 5432 数据服务。此模型只检查网络可达性，连接后的身份认证和业务授权还需要单独验证。', position: [3.2, .4, -1.1], color: '#758cb0' },
  { id: 'office', label: '办公终端', zone: '内网', detail: '位于内网也不自动拥有访问数据库的权限。此例没有为办公终端设置数据库允许规则。', position: [3.4, .4, 1.8], color: '#a4ab82' }
];
export const layerObjects = [
  { id: 'application', label: '应用数据', detail: '应用实际需要传递的内容。改变字节数，观察每层的长度如何随之变化。', color: '#86ae98' },
  { id: 'transport', label: 'TCP 段', detail: '添加 20 字节的基本 TCP 首部。本例不包括 TCP 选项。', color: '#789db7' },
  { id: 'network', label: 'IPv4 包', detail: '再添加 20 字节的基本 IPv4 首部。本例不包括 IP 选项，不演示分片。', color: '#b89b6c' },
  { id: 'link', label: '以太网帧', detail: '添加 14 字节帧头和 4 字节 FCS；载荷不足 46 字节时填充。本例不包含前导码、帧间隙与 VLAN 标签。', color: '#a4a4bd' }
];
export function networkTrace(scenario, allowDatabase) {
  if (scenario === 'public-web') return [
    { node: 'outside', action: 'sent', text: '公网客户端发起 TCP 443 请求。' },
    { node: 'web', action: 'delivered', text: '匹配公网到 DMZ 的 HTTPS 规则，请求到达 Web 服务。' }
  ];
  const source = scenario === 'web-db' ? 'web' : scenario === 'direct-db' ? 'outside' : scenario === 'office-db' ? 'office' : null;
  if (!source) throw new Error('未知的教学场景。');
  const allowed = source === 'web' && allowDatabase;
  const trace = [{ node: source, action: 'sent', text: `${objects.find(item => item.id === source).label}发起数据库 TCP 5432 请求。` },
    { node: 'gateway', action: allowed ? 'allowed' : 'denied', text: allowed ? '匹配 Web → 数据库 TCP 5432 允许规则，继续转发。' : '没有匹配的允许规则，在内网边界默认拒绝。' }];
  if (allowed) trace.push({ node: 'database', action: 'delivered', text: '请求到达数据库，网络路径已放行；业务身份与权限仍需另行验证。' });
  return trace;
}
export function layerSizes(payload) {
  if (!Number.isInteger(payload) || payload < 0 || payload > 1460) throw new Error('请输入 0–1460 之间的整数字节数。');
  const tcp = payload + 20, ip = tcp + 20, padding = Math.max(0, 46 - ip);
  return { payload, tcp, ip, frame: 14 + ip + padding + 4, padding };
}
