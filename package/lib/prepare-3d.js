import {mkdir,copyFile} from 'node:fs/promises';
import {resolve,join} from 'node:path';
export async function prepare3D(outputDirectory){
  const directory=resolve(outputDirectory);
  await mkdir(directory,{recursive:true});
  const script=join(directory,'teaching-3d.js'),license=join(directory,'THREE-LICENSE.txt');
  await copyFile(new URL('../web/vendor/teaching-3d.js',import.meta.url),script);
  await copyFile(new URL('../web/vendor/THREE-LICENSE.txt',import.meta.url),license);
  return {directory,script,license,global:'Teaching3D'};
}
