import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {zipSync} from 'fflate';
const root=fileURLToPath(new URL('..',import.meta.url));
const allowed=['app','public/paint','public/projects/catalog.json','scripts','docs','tests','client.tsx','index.html','package.json','package-lock.json','vite.config.ts','.gitignore','README.md','LICENSE','ASSETS.md'];
const source={};
async function add(relative){const full=path.join(root,relative),stat=await fs.lstat(full);if(stat.isSymbolicLink())throw new Error('拒绝打包符号链接：'+relative);if(stat.isDirectory()){for(const name of (await fs.readdir(full)).sort())if(name!=='.DS_Store')await add(relative+'/'+name);}else source['starry-portfolio-template/'+relative]=new Uint8Array(await fs.readFile(full));}
const catalog=JSON.parse(await fs.readFile(path.join(root,'public/projects/catalog.json'),'utf8'));
if(catalog.projects.length)throw new Error('通用模板打包要求项目清单为空，防止误发个人项目。');
for(const name of allowed)await add(name);
await fs.mkdir(path.join(root,'artifacts'),{recursive:true});
await fs.writeFile(path.join(root,'artifacts/starry-portfolio-template.zip'),zipSync(source,{level:6}));
console.log('模板已打包：artifacts/starry-portfolio-template.zip（'+Object.keys(source).length+' 个文件，项目数为 0）');
