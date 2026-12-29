/* chunk loader: reconstructs split assets (<60KB each) in original order */
(function(){var R=window.__CHUNKS=window.__CHUNKS||{};
window.__takeChunk=function(k){var v=(R[k]||[]).join('');delete R[k];return v;};
window.__execChunk=function(k){var s=document.createElement('script');s.textContent=window.__takeChunk(k)+'\n//# sourceURL='+k+'.js';document.head.appendChild(s);s.remove();};
window.__loadChunked=function(k,n,base,q){return new Promise(function(resolve){var left=n,done=false;
function fail(){if(!done){done=true;delete R[k];resolve(false);}}
if(!n){resolve(false);return;}
for(var i=1;i<=n;i++){var s=document.createElement('script');s.async=false;
s.src=base+String(i).padStart(3,'0')+'.js'+(q||'');
s.onload=function(){if(--left===0&&!done){done=true;try{window.__execChunk(k);resolve(true);}catch(e){resolve(false);}}};
s.onerror=fail;document.head.appendChild(s);}});};})();
