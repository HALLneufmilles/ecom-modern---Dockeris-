'use strict';
// Prepared component: no operational route, proxy setting or migration uses this yet.
const {createHmac}=require('node:crypto');
const proxyaddr=require('proxy-addr'),ipaddr=require('ipaddr.js');
const WINDOW_SECONDS=900,IP_LIMIT=20,PAIR_LIMIT=5;
function canonical(address){
  if(typeof address!=='string'||address.includes('%')||!ipaddr.isValid(address))throw Error('CLIENT_IP_UNAVAILABLE');
  return ipaddr.process(address).toString();
}
function clientAddressResolver(trustedProxies=[]){
  if(!Array.isArray(trustedProxies)||trustedProxies.length>16)throw Error('INVALID_PROXY_ALLOWLIST');
  // Exact, explicitly configured proxy addresses; never trust a hop count or all networks.
  const approved=new Set(trustedProxies.map(canonical));
  const trust=address=>approved.has(canonical(address));
  return req=>{
    const peer=canonical(req.socket?.remoteAddress);
    if(!approved.has(peer))return peer; // Spoofed forwarding headers are ignored.
    const header=req.headers?.['x-forwarded-for'];
    if(typeof header!=='string'||!header.trim()||header.length>2048||header.split(',').length>16)throw Error('CLIENT_IP_UNAVAILABLE');
    return canonical(proxyaddr(req,trust)); // Walk right-to-left; stop at the first untrusted hop.
  };
}
function limitKeys(ip,orderId,pepper){
  if(typeof pepper!=='string'||Buffer.byteLength(pepper)<32)throw Error('LIMIT_KEY_UNAVAILABLE');
  if(typeof orderId!=='string'||!/^order_[A-Za-z0-9_-]{1,120}$/.test(orderId))throw Error('INVALID_ORDER_REFERENCE');
  const address=canonical(ip);
  const hash=value=>createHmac('sha256',pepper).update(JSON.stringify(value)).digest('hex');
  return {ip:hash(['guest-exchange-ip',address]),pair:hash(['guest-exchange-pair',address,orderId])};
}
// All attempts consume the IP budget, including invalid tokens and pair-level refusals.
// Sliding windows avoid double bursts at a fixed reset boundary. Refusals never
// add a timestamp to an already saturated budget.
function decision(ipRow,pairRow,now){
  const fresh=(row,limit)=>{
    const times=(row?.attempt_times??[]).map(value=>+new Date(value));
    if(times.some(time=>!Number.isFinite(time)||time>now)||times.length!==Number(row?.attempts??0)||times.length>limit)throw Error('INVALID_LIMIT_STATE');
    const active=times.filter(time=>time>now-WINDOW_SECONDS*1000).sort((a,b)=>a-b).map(time=>new Date(time));
    return {window_start:active[0]??new Date(now),attempt_times:active,attempts:active.length,limit};
  };
  const ip=fresh(ipRow,IP_LIMIT),pair=fresh(pairRow,PAIR_LIMIT);
  if(ip.attempts>=IP_LIMIT)return {allowed:false,retryAfterSeconds:Math.max(1,...[ip,...(pair.attempts>=PAIR_LIMIT?[pair]:[])].map(row=>Math.ceil((+row.window_start+WINDOW_SECONDS*1000-now)/1000))),ip,pair,write:false};
  ip.attempts++;
  ip.attempt_times.push(new Date(now));
  const allowed=pair.attempts<PAIR_LIMIT;
  if(allowed){pair.attempts++;pair.attempt_times.push(new Date(now));}
  const blocked=[...(!allowed?[pair]:[]),...(!allowed&&ip.attempts>=IP_LIMIT?[ip]:[])];
  return {allowed,retryAfterSeconds:allowed?0:Math.max(1,...blocked.map(row=>Math.ceil((+row.window_start+WINDOW_SECONDS*1000-now)/1000))),ip,pair,write:true};
}
const schema=`CREATE TABLE public.a2_guest_exchange_limit (
 bucket_key text PRIMARY KEY CHECK (bucket_key ~ '^[a-f0-9]{64}$'),
 window_start timestamptz NOT NULL,
 attempts integer NOT NULL CHECK (attempts BETWEEN 0 AND 20),
 attempt_times timestamptz[] NOT NULL,
 CHECK (cardinality(attempt_times)=attempts)
);`;
function postgresLimiter(database,pepper){
  return {take:async(ip,orderId)=>{
    const keys=limitKeys(ip,orderId,pepper);
    return database.transaction(async trx=>{
      await trx.raw("SET LOCAL statement_timeout='3s'; SET LOCAL lock_timeout='1s'");
      // Every pair belongs to exactly one IP: one common lock serializes both budgets.
      await trx.raw('SELECT pg_advisory_xact_lock(hashtextextended(?,0))',[keys.ip]);
      const now=+(await trx.raw('SELECT clock_timestamp() now')).rows[0].now;
      const rows=(await trx('a2_guest_exchange_limit').select('*').whereIn('bucket_key',[keys.ip,keys.pair]));
      const result=decision(rows.find(row=>row.bucket_key===keys.ip),rows.find(row=>row.bucket_key===keys.pair),now);
      if(result.write){
        for(const [key,row]of [[keys.ip,result.ip],[keys.pair,result.pair]]){
          await trx('a2_guest_exchange_limit').insert({bucket_key:key,window_start:row.window_start,attempts:row.attempts,attempt_times:row.attempt_times})
            .onConflict('bucket_key').merge();
        }
      }
      return {allowed:result.allowed,retryAfterSeconds:result.retryAfterSeconds};
    });
  }};
}
async function guardedExchange({req,orderId,token,resolveAddress,limiter,exchange}){
  let quota;
  try{quota=await limiter.take(resolveAddress(req),orderId);}catch{
    return {status:503,body:{error:'exchange_unavailable'},headers:{'Cache-Control':'no-store'}};
  }
  if(!quota.allowed)return {status:429,body:{error:'exchange_temporarily_limited'},headers:{'Cache-Control':'no-store','Retry-After':String(quota.retryAfterSeconds)}};
  // Credentials remain internal. A future HTTP adapter must use an HttpOnly cookie.
  return {status:200,session:await exchange(orderId,token)};
}
module.exports={clientAddressResolver,canonical,limitKeys,decision,postgresLimiter,guardedExchange,schema,WINDOW_SECONDS,IP_LIMIT,PAIR_LIMIT};
