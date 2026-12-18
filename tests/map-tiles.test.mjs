import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile,readdir,rm,mkdir,symlink} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import sharp from 'sharp';
import {mapTileStore} from '../dist-server/map-tiles.js';
import {createRequire} from 'node:module';
import {runInNewContext} from 'node:vm';
const require=createRequire(import.meta.url);
const ts=require('typescript'),runtime={};
runInNewContext(ts.transpileModule(await readFile(new URL('../src/map-tile-layout.ts',import.meta.url),'utf8'),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS}}).outputText,{exports:runtime});
const {visibleMapTiles}=runtime;

test('existing maps generate a reusable complete pyramid atomically; small and animated maps retain original rendering',async()=>{
 const root=await mkdtemp(path.join(tmpdir(),'map-tiles-'));
 try{
  const uploads=path.join(root,'uploads'),pub=path.join(root,'public'),cache=path.join(root,'tiles');
  await mkdir(uploads);await mkdir(path.join(pub,'maps'),{recursive:true});
  const store=mapTileStore(uploads,pub,cache);
  await sharp({create:{width:2301,height:1217,channels:4,background:'#ab7654'}}).webp().toFile(path.join(uploads,'big.webp'));
  const [a,b]=await Promise.all([store.prepare('/uploads/big.webp'),store.prepare('/uploads/big.webp')]);
  assert.deepEqual(a,b);assert.equal(a.width,2301);assert.equal(a.height,1217);
  const dir=path.join(cache,a.tiles.baseUrl.split('/').at(-1));
  assert.equal((await readdir(cache)).length,1);
  assert.deepEqual(JSON.parse(await readFile(path.join(dir,'manifest.json'),'utf8')),a);
  for(const [i,l] of a.tiles.levels.entries()){
   const files=await readdir(path.join(dir,String(i)));assert.equal(files.length,l.columns*l.rows);
   const edge=await sharp(path.join(dir,String(i),(l.columns-1)+'_'+(l.rows-1)+'.webp')).metadata();
   assert.equal(edge.width,l.width-(l.columns-1)*512);assert.equal(edge.height,l.height-(l.rows-1)*512);
  }
  assert.deepEqual(await store.prepare('/uploads/big.webp'),a);
  await sharp({create:{width:300,height:200,channels:3,background:'red'}}).png().toFile(path.join(uploads,'small.png'));
  assert.deepEqual(await store.prepare('/uploads/small.png'),{width:300,height:200});
  const frames=Buffer.concat([Buffer.alloc(2200*20*3,80),Buffer.alloc(2200*20*3,180)]);
  await sharp(frames,{raw:{width:2200,height:40,pageHeight:20,channels:3}}).gif({delay:[100,100],loop:0}).toFile(path.join(uploads,'animated.gif'));
  const gif=await store.prepare('/uploads/animated.gif');assert.equal(gif.tiles,undefined);assert.equal(gif.height,20);
  await symlink(path.join(uploads,'small.png'),path.join(pub,'maps','escape.png'));
  for(const url of ['/etc/passwd','/uploads/../secret','/uploads/%2E%2E','/uploads/missing.png','/maps/escape.png','https://example.com/map.jpg']){
   assert.equal(await store.prepare(url),null,url);
  }
  await store.discard('/uploads/big.webp');assert.deepEqual(await readdir(cache),[]);
 }finally{await rm(root,{recursive:true,force:true});}
});

test('viewport selection covers visible edges, respects pixel density and culls offscreen maps',()=>{
 const info={width:7680,height:5120,tiles:{baseUrl:'/map-tiles/test',size:512,preview:'preview.webp',levels:[{width:960,height:640,columns:2,rows:2},{width:1920,height:1280,columns:4,rows:3},{width:3840,height:2560,columns:8,rows:5},{width:7680,height:5120,columns:15,rows:10}]}};
 const view={left:0,top:0,width:1200,height:800};
 const full=visibleMapTiles(info,view,view,1);assert.equal(full.length,12);assert.ok(full.every(t=>t.key.startsWith('1/')));
 const zoom=visibleMapTiles(info,{left:-5400,top:-3600,width:12000,height:8000},view,1);
 assert.ok(zoom.length<25);assert.ok(zoom.every(t=>t.key.startsWith('3/')));
 const retina=visibleMapTiles(info,view,view,2);assert.ok(retina.every(t=>t.key.startsWith('2/')));
 assert.equal(visibleMapTiles(info,{...view,left:1300},view,1).length,0);
 assert.ok(full.every(t=>t.left>=0&&t.top>=0&&t.left+t.width<=100.00001&&t.top+t.height<=100.00001));
});
