const { Client, Account, TablesDB, Query } = require("node-appwrite");
module.exports = async ({ req, res, log, error }) => {
 try {
  const parsed=(()=>{try{return JSON.parse(req.body||"{}")}catch{return {}}})();
  const body=req.bodyJson&&Object.keys(req.bodyJson).length?req.bodyJson:parsed;const action=body.action||req.query?.action;const requestId=body.requestId||req.query?.requestId;
  const serverClient=new Client().setEndpoint(process.env.APPWRITE_FUNCTION_API_ENDPOINT).setProject(process.env.APPWRITE_FUNCTION_PROJECT_ID).setKey(process.env.APPWRITE_FUNCTION_API_KEY);
  const tables=new TablesDB(serverClient),databaseId="vanamora";
  const read=async tableId=>{const result=await tables.listRows({databaseId,tableId,queries:[Query.limit(500),Query.orderDesc("$createdAt")]});return result.rows||[];};
  if(action==="public-summary"){
   const [farmers,parcels,trees]=await Promise.all([read("farmer_profiles"),read("land_parcels"),read("tree_groups")]);
   const map={};for(const t of trees){const k=String(t.species||"Other");map[k]=(map[k]||0)+Number(t.treeCount||0);}
   const states=new Set(farmers.map(x=>x.state).filter(Boolean)),districts=new Set(farmers.map(x=>x.district).filter(Boolean));
   return res.json({ok:true,data:{totalFarmers:farmers.length,approvedFarmers:farmers.filter(x=>x.reviewStatus==="approved").length,totalTrees:trees.reduce((s,x)=>s+Number(x.treeCount||0),0),varieties:Object.keys(map).length,totalLandHectares:parcels.reduce((s,x)=>s+Number(x.areaHectares||0),0),totalParcels:parcels.length,states:states.size,districts:districts.size,species:Object.entries(map).sort((a,b)=>b[1]-a[1]).map(([name,count])=>({name,count}))}});
  }
  const jwt=req.headers["x-appwrite-user-jwt"]||req.headers["X-Appwrite-User-JWT"];
  if(!jwt)return res.json({ok:false,message:"Sign in required."},401);
  const userClient=new Client().setEndpoint(process.env.APPWRITE_FUNCTION_API_ENDPOINT).setProject(process.env.APPWRITE_FUNCTION_PROJECT_ID).setJWT(jwt);
  const user=await new Account(userClient).get();
  if((user.email||"").toLowerCase()!==(process.env.VANAMORA_ADMIN_EMAIL||"").toLowerCase())return res.json({ok:false,message:"Administrator access denied."},403);
  if(action==="match-company-request"){
   const request=await tables.getRow({databaseId,tableId:"company_requests",rowId:requestId});
   const [farmers,parcels,trees]=await Promise.all([read("farmer_profiles"),read("land_parcels"),read("tree_groups")]);
   const parcelById=new Map(parcels.map(p=>[p.$id,p])),treeByOwner={};
   for(const t of trees){const p=parcelById.get(t.parcelId);if(!p)continue;(treeByOwner[t.ownerUserId]||=[]).push({species:t.species,count:Number(t.treeCount||0)});}
   let candidates=farmers.map(f=>{const groups=treeByOwner[f.userId]||[];return {...f,groups,treeCount:groups.reduce((s,g)=>s+g.count,0)};}).filter(f=>f.treeCount>0);
   if(request.state)candidates=candidates.filter(f=>(f.state||"").toLowerCase()===request.state.toLowerCase());
   if(request.district)candidates=candidates.filter(f=>(f.district||"").toLowerCase()===request.district.toLowerCase());
   const prefs=String(request.speciesPreference||"").split(/[,;]+/).map(x=>x.trim().toLowerCase()).filter(Boolean);
   if(prefs.length)candidates=candidates.filter(f=>f.groups.some(g=>prefs.some(p=>g.species.toLowerCase().includes(p))));
   for(let i=candidates.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[candidates[i],candidates[j]]=[candidates[j],candidates[i]];}
   const chosen=candidates.slice(0,Number(request.farmerTarget));
   const farmersOut=chosen.map(f=>({userId:f.userId,name:f.fullName,village:f.village,district:f.district,state:f.state,treeCount:f.treeCount,species:f.groups.map(g=>({name:g.species,count:g.count}))}));
   const treeCount=farmersOut.reduce((s,f)=>s+f.treeCount,0);
   await tables.updateRow({databaseId,tableId:"company_requests",rowId:request.$id,data:{status:"matched",matchedFarmerCount:farmersOut.length,matchedTreeCount:treeCount,matchedFarmerIds:JSON.stringify(farmersOut.map(f=>f.userId)),matchSummary:JSON.stringify(farmersOut)}});
   return res.json({ok:true,data:{farmerCount:farmersOut.length,treeCount,farmerTarget:Number(request.farmerTarget),treeTarget:Number(request.treeTarget),farmers:farmersOut}});
  }
  const [farmers,parcels,trees,companyRequests]=await Promise.all([read("farmer_profiles"),read("land_parcels"),read("tree_groups"),read("company_requests")]);
  return res.json({ok:true,data:{farmers:farmers.map(({$id,$createdAt,$updatedAt,...r})=>({...r,id:$id,createdAt:r.createdAt||$createdAt})),parcels:parcels.map(({$id,...r})=>({...r,id:$id})),trees:trees.map(({$id,...r})=>({...r,id:$id})),companyRequests:companyRequests.map(({$id,...r})=>({...r,id:$id})),enquiries:[]}});
 }catch(e){error(e?.stack||e?.message||String(e));return res.json({ok:false,message:e?.message||"Admin records could not be loaded."},500);}
};