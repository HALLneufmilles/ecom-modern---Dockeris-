'use strict';
const {setTimeout:delay}=require('node:timers/promises');
// Each check completes (and releases its transaction) before the next delay.
// The bridge charges the quota once, outside this bounded wait.
async function waitForFirstAccess(check,{now=Date.now,sleep=delay}={}){
 const deadline=now()+10000;
 let stopped=false,timer;
 const timeout=new Promise(resolve=>{timer=setTimeout(()=>{stopped=true;resolve(null);},10000);});
 const poll=async()=>{
  for(let attempt=0;attempt<21&&!stopped;attempt++){
   const access=await check();
   if(stopped||now()>deadline)return null;
   if(access)return access;
   const remaining=deadline-now();
   if(remaining<=0||attempt===20)return null;
   await sleep(Math.min(500,remaining));
  }
  return null;
 };
 // A slow in-flight transaction may finish after the HTTP response (as with a
 // lost response), but cannot release a credential or start another attempt.
 // Its existing database timeouts still apply; no financial operation is run.
 try{return await Promise.race([poll(),timeout]);}
 finally{stopped=true;clearTimeout(timer);}
}
module.exports={waitForFirstAccess};
