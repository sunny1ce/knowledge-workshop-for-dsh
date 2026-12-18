(function(root){
  const nodes=[{id:'client',name:'访问终端',position:[-7,0,0],description:'发起读取或写入请求。网络位置不自动赋予身份或权限。'},{id:'identity',name:'身份认证',position:[-3,2,-2],description:'验证凭据是否有效。认证通过不代表具有资源访问权限。'},{id:'policy',name:'授权决策',position:[1,0,0],description:'依据角色和操作判定权限。分析员只能读取，管理员可读取和写入，访客无权访问。'},{id:'gateway',name:'网络策略',position:[4,2,2],description:'检查到数据服务的网络通道是否允许。角色权限不能代替网络策略。'},{id:'database',name:'教学数据库',position:[8,0,0],description:'只在身份、授权和网络策略全部满足时接收请求。数据为教学模拟，不连接真实系统。'}];
  function trace(config){
    const role=config.role, operation=config.operation;
    if(!['guest','analyst','admin'].includes(role)||!['read','write'].includes(operation))throw Error('无效的角色或操作');
    const steps=[{node:'client',state:'start',text:'终端发起'+(operation==='read'?'读取':'写入')+'教学数据请求。'}];
    if(!config.authenticated){steps.push({node:'identity',state:'deny',text:'身份认证失败：凭据无效，请求在认证环节停止。'});return steps;}
    steps.push({node:'identity',state:'allow',text:'身份认证通过，继续验证本次操作权限。'});
    if(role==='guest'||(role==='analyst'&&operation==='write')){steps.push({node:'policy',state:'deny',text:'授权拒绝：'+(role==='guest'?'访客没有数据访问权限。':'分析员只有读取权限，不能写入。')});return steps;}
    steps.push({node:'policy',state:'allow',text:'角色授权通过：'+(role==='admin'?'管理员':'分析员')+'允许本次'+(operation==='read'?'读取':'写入')+'操作。'});
    if(!config.networkAllowed){steps.push({node:'gateway',state:'deny',text:'网络策略拒绝：到数据服务的通道关闭，身份和授权不能绕过此检查。'});return steps;}
    steps.push({node:'gateway',state:'allow',text:'网络策略允许，转交数据服务。'});
    steps.push({node:'database',state:'allow',text:'请求到达教学数据库；三个条件全部通过。'});return steps;
  }
  root.IdentityTeaching={nodes,trace};
})(typeof window==='undefined'?globalThis:window);
