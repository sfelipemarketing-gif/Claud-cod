const { chromium } = require('playwright'); const fs=require('fs');
(async()=>{
 const times=process.argv.slice(3).map(Number), outdir=process.argv[2];
 const b=await chromium.launch({args:['--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist']});
 const p=await b.newPage({viewport:{width:1080,height:1920}});
 p.on('console',m=>{ if(m.type()==='error') console.log('ERR',m.text())}); p.on('pageerror',e=>console.log('PAGEERR',e.message));
 await p.goto('http://127.0.0.1:8765/index.html'); await p.waitForFunction('window.READY',null,{timeout:120000});
 for(const t of times){ const t0=Date.now(); const d=await p.evaluate(t=>window.renderFrame(t),t); fs.writeFileSync(`${outdir}/s_${t.toFixed(2)}.jpg`,Buffer.from(d.split(',')[1],'base64')); console.log(t,Date.now()-t0,'ms'); }
 await b.close();})();
