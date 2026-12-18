(() => {
  'use strict';
  const nodes = [
    { id: 'outside', label: '公网客户端', zone: '互联网', address: '203.0.113.10', service: '发起请求', position: [-7, 1.1, 0] },
    { id: 'edge', label: '边界防火墙', zone: 'DMZ 边界', address: '198.51.100.1', service: '检查公网访问规则', position: [-3.8, 1.2, 0] },
    { id: 'web', label: 'Web 服务', zone: 'DMZ', address: '172.16.10.20', service: 'HTTPS · TCP443', position: [-.6, 1.1, -1.6] },
    { id: 'inside', label: '内网防火墙', zone: '内网边界', address: '10.0.0.1', service: '检查来源和数据库端口', position: [2, 1.2, 0] },
    { id: 'database', label: '数据库', zone: '内网', address: '10.0.20.30', service: 'PostgreSQL · TCP5432', position: [5.7, 1.3, -1.7] },
    { id: 'office', label: '办公终端', zone: '内网', address: '10.0.10.50', service: '不具备数据库访问权限', position: [5.7, 1.1, 2.2] }
  ];
  const scenarios = {
    web: { source: 'outside', destination: 'web', protocol: 'TCP', port: 443, route: ['outside', 'edge', 'web'] },
    'direct-db': { source: 'outside', destination: 'database', protocol: 'TCP', port: 5432, route: ['outside', 'edge', 'inside', 'database'] },
    'web-db': { source: 'web', destination: 'database', protocol: 'TCP', port: 5432, route: ['web', 'inside', 'database'] },
    'office-db': { source: 'office', destination: 'database', protocol: 'TCP', port: 5432, route: ['office', 'inside', 'database'] }
  };

  function trace(scenario, allowDatabase) {
    const request = scenarios[scenario];
    if (!request) throw new Error('未知请求场景');
    const packet = {
      source: nodes.find(node => node.id === request.source).address,
      destination: nodes.find(node => node.id === request.destination).address,
      protocol: request.protocol, port: request.port
    };
    const events = [{
      node: request.source, action: 'sent', packet,
      rule: '尚未检查',
      text: '来源设备发出请求，沿拓扑到达第一个策略检查点。'
    }];
    for (const id of request.route.slice(1)) {
      if (id === 'edge' || id === 'inside') {
        const allowed = id === 'edge'
          ? request.source === 'outside' && request.destination === 'web' && request.port === 443
          : allowDatabase && request.source === 'web' && request.destination === 'database' && request.port === 5432;
        const rule = allowed
          ? id === 'edge' ? '允许公网 → DMZ Web · TCP443' : '允许 DMZ Web → 数据库 · TCP5432'
          : '未匹配允许规则，默认拒绝';
        events.push({
          node: id, action: allowed ? 'allowed' : 'denied', packet, rule,
          text: allowed ? '请求匹配当前检查点的允许规则，继续前往目标。' : '请求在此处被拦截，后续路径不会收到本次请求。'
        });
        if (!allowed) break;
      } else {
        events.push({
          node: id, action: 'delivered', packet,
          rule: '路径中的策略检查均已放行',
          text: '本实验的请求已到达目标服务。服务侧身份认证与业务授权仍属于后续检查。'
        });
      }
    }
    return events;
  }
  globalThis.NetworkLabModel = Object.freeze({
    nodes: Object.freeze(nodes.map(node => Object.freeze({ ...node, position: Object.freeze(node.position) }))),
    trace
  });
})();
