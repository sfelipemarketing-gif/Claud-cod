const { chromium } = require('playwright'); const fs=require('fs');
(async()=>{
 const [outdir,a,b,stride]=[process.argv[2],+process.argv[3],+process.argv[4],+process.argv[5]||1];
 const br=await chromium.launch({args:['--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist']});
 const p=await br.newPage({viewport:{width:1080,height:1920}});
 p.on('pageerror',e=>console.log('PAGEERR',e.message));
 await p.goto('http://127.0.0.1:8765/index.html'); await p.waitForFunction('window.READY',null,{timeout:120000});
 for(let f=a;f<b;f+=stride){ const fn=`${outdir}/f_${String(f).padStart(5,'0')}.jpg`; if(fs.existsSync(fn)) continue;
   const d=await p.evaluate(t=>window.renderFrame(t),f/30); fs.writeFileSync(fn,Buffer.from(d.split(',')[1],'base64')); if(f%60<stride) console.log('frame',f); }
 await br.close(); console.log('DONE');})();
