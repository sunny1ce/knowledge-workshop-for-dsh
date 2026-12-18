#!/usr/bin/env node
import {resolve,join} from 'node:path';import {startWorkbench} from '../lib/workbench/server.js';import {startLocalCampus} from '../lib/campus/launch.js';
const root=resolve(process.env.WORKSHOP_DATA_DIR||'.workshop');let app,campus;
try{
 app=await startWorkbench({root,port:Number(process.env.WORKSHOP_PORT||4173),defaultView:'focus',unified:true,campusUrl:()=>campus?.url||null});
 campus=await startLocalCampus({root:join(root,'campus'),workshop:app.workshop,workbenchURL:app.url+'focus/'});
 console.log(`知识点工坊\n教学首页：${app.url}\nAI 备课：${app.url}focus/\n个人教学空间：${campus.url}\n数据目录：${root}\n按Ctrl+C停止。`);
 const close=async()=>{await campus.close();await app.close();process.exit(0);};process.once('SIGINT',close);process.once('SIGTERM',close);
}catch(error){await campus?.close().catch(()=>{});await app?.close().catch(()=>{});console.error('启动失败：'+error.message);process.exitCode=1;}
