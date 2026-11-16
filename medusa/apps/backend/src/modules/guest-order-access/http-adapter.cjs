'use strict';
// Shared by the Medusa route and real socket tests. Never sign reconstructed JSON.
function internalGuestHttpAdapter(resolveHandler){
 return async(req,res)=>{
  res.setHeader('Cache-Control','no-store');
  try{
   if(!Buffer.isBuffer(req.rawBody)&&typeof req.rawBody!=='string')throw Error('raw body required');
   const handler=await resolveHandler(req);
   const result=await handler({method:req.method,path:req.originalUrl,headers:req.headers,
    body:Buffer.isBuffer(req.rawBody)?req.rawBody:Buffer.from(req.rawBody)});
   return res.status(result.status).json(result.body);
  }catch{return res.status(503).json({error:'internal_unavailable'});}
 };
}
module.exports={internalGuestHttpAdapter};
