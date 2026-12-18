#!/usr/bin/env node
import {resolve} from 'node:path';import {startCampus} from '../lib/campus/server.js';
try{
 const app=await startCampus({root:resolve(process.env.CAMPUS_DATA_DIR||'.workshop/campus'),host:process.env.CAMPUS_HOST||'127.0.0.1',port:Number(process.env.CAMPUS_PORT||4174),previewPort:Number(process.env.CAMPUS_PREVIEW_PORT||4175),publicURL:process.env.CAMPUS_PUBLIC_URL||null,previewURL:process.env.CAMPUS_PREVIEW_URL||null});
 console.log(`个人教学空间：${app.url}\n材料预览：${app.previewUrl}\n账号和教学数据：${app.root}\n首次打开请自行注册教师或学生账号。`);
 const close=async()=>{await app.close();process.exit(0);};process.once('SIGINT',close);process.once('SIGTERM',close);
}catch(error){console.error('教学空间启动失败：'+error.message);process.exitCode=1;}
