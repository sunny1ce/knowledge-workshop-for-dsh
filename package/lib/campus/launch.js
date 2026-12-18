import {startCampus} from './server.js';
/** Local launcher uses a free pair without exposing the existing authoring APIs. */
export async function startLocalCampus({root,workbenchURL,workshop=null,port=4174,previewPort=4175}={}){
 for(let attempt=0;attempt<10;attempt++){
  try{return await startCampus({root,workbenchURL,workshop,port:port===0?0:port+attempt*2,previewPort:previewPort===0?0:previewPort+attempt*2});}
  catch(error){if(error.code!=='EADDRINUSE'||port+attempt*2>=65533||previewPort+attempt*2>=65533)throw error;}
 }
 throw Error('教学空间端口被占用，请指定其他端口。');
}
