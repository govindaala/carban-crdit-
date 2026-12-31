const { Client, Account, TablesDB, Query, ID, Permission, Role } = require("node-appwrite");
module.exports = async ({ req, res, log, error }) => {
 try {
  const action=req.query?.action,requestId=req.query?.requestId;
  const jwt=req.headers["x-appwrite-user-jwt"]||req.headers["X-Appwrite-User-JWT"];
  if(!jwt)return res.json({ok:false,message:"Sign in required."},401);
  const endpoint=process.env.APPWRITE_FUNCTION_API_ENDPOINT,projectId=process.env.APPWRITE_FUNCTION_PROJECT_ID,apiKey=process.env.APPWRITE_FUNCTION_API_KEY;
  if(!endpoint||!projectId||!apiKey)throw new Error("Appwrite Function runtime credentials are unavailable. Check function scopes and runtime environment.");
  const serviceClient=new Client().setEndpoint(endpoint).setProject(projectId).setKey(apiKey);
  const tables=new TablesDB(serviceClient),databaseId="vanamora";
  if(action==="public-summary"){
   const result=await tables.listRows({databaseId,tableId:"public_impact",queries:[Query.limit(1)]});
   return res.json({ok:true,data:result.rows?.[0]||null});
  }
  if(!jwt)return res.json({ok:false,message:"Sign in required."},401);
  const userClient=new Client().setEndpoint(endpoint).setProject(projectId).setJWT(jwt);
  const account=new Account(userClient),user=await account.get();
  if((user.email||"").toLowerCase()!==(process.env.VANAMORA_ADMIN_EMAIL||"").toLowerCase())return res.json({ok:false,message:"Administrator access denied."},403);
  const read=async tableId=>{const result=await tables.listRows({databaseId,tableId,queries:[Query.limit(500),Query.orderDesc("$createdAt")]});return result.rows||[];};
  const [farmers,parcels,trees,companyRequests]=await Promise.all([read("farmer_profiles"),read("land_parcels"),read("tree_groups"),read("company_requests")]);
  const makeSummary=()=>{
   const map={};for(const t of trees){const k=String(t.species||"Other");map[k]=(map[k]||0)+Number(t.treeCount||0);}
   const states=new Set(farmers.map(x=>x.state).filter(Boolean)),districts=new Set(farmers.map(x=>x.district).filter(Boolean));
   return {totalFarmers:farmers.length,approvedFarmers:farmers.filter(x=>x.reviewStatus==="approved").length,totalTrees:trees.reduce((s,x)=>s+Number(x.treeCount||0),0),varieties:Object.keys(map).length,totalLandHectares:parcels.reduce((s,x)=>s+Number(x.areaHectares||0),0),treeAreaHectares:trees.some(x=>x.treeAreaHectares!==null&&x.treeAreaHectares!==undefined)?trees.reduce((s,x)=>s+Number(x.treeAreaHectares||0),0):null,totalParcels:parcels.length,states:states.size,districts:districts.size,speciesJson:JSON.stringify(Object.entries(map).sort((a,b)=>b[1]-a[1]).map(([name,count])=>({name,count}))),updatedAt:new Date().toISOString()};
  };
  const summary=makeSummary();
  const existing=await tables.listRows({databaseId,tableId:"public_impact",queries:[Query.limit(1)]});
  if(existing.rows?.length){await tables.updateRow({databaseId,tableId:"public_impact",rowId:existing.rows[0].$id,data:summary});}
  else{await tables.createRow({databaseId,tableId:"public_impact",rowId:"current",data:summary,permissions:[Permission.read(Role.any()),Permission.update(Role.user(user.$id))]});}
  if(action==="match-company-request"){
   const request=await tables.getRow({databaseId,tableId:"company_requests",rowId:requestId});
   const parcelById=new Map(parcels.map(p=>[p.$id,p])),treeByOwner={};
   for(const t of trees){const p=parcelById.get(t.parcelId);if(!p)continue;(treeByOwner[t.ownerUserId]||=[]).push({species:t.species,count:Number(t.treeCount||0),origin:t.treeOrigin||"not-recorded",category:t.treeCategory||"not-recorded"});}
   const usedIds=new Set();for(const cr of companyRequests){if(cr.$id!==request.$id&&cr.status==="matched"){try{JSON.parse(cr.matchedFarmerIds||"[]").forEach(id=>usedIds.add(id));}catch{}}}let candidates=farmers.map(f=>{const groups=treeByOwner[f.userId]||[];return {...f,groups,treeCount:groups.reduce((s,g)=>s+g.count,0)};}).filter(f=>f.treeCount>0&&!usedIds.has(f.userId));
   if(request.state)candidates=candidates.filter(f=>(f.state||"").toLowerCase()===request.state.toLowerCase());
   if(request.district)candidates=candidates.filter(f=>(f.district||"").toLowerCase()===request.district.toLowerCase());
   const prefs=String(request.speciesPreference||"").split(/[,;]+/).map(x=>x.trim().toLowerCase()).filter(Boolean);
   if(prefs.length)candidates=candidates.filter(f=>f.groups.some(g=>prefs.some(p=>g.species.toLowerCase().includes(p))));
   let chosen=[],bestTreeCount=-1;const trials=Math.min(100,Math.max(20,candidates.length*2));for(let trial=0;trial<trials;trial++){const shuffled=[...candidates];for(let i=shuffled.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[shuffled[i],shuffled[j]]=[shuffled[j],shuffled[i]];}const sample=shuffled.slice(0,Number(request.farmerTarget));const count=sample.reduce((sum,f)=>sum+f.treeCount,0);if(count>bestTreeCount){chosen=sample;bestTreeCount=count;}if(count>=Number(request.treeTarget)){chosen=sample;bestTreeCount=count;break;}}
   const farmersOut=chosen.map(f=>({userId:f.userId,name:f.fullName,village:f.village,district:f.district,state:f.state,reviewStatus:f.reviewStatus||"pending",treeCount:f.treeCount,species:f.groups.map(g=>({name:g.species,count:g.count,origin:g.origin,category:g.category}))}));
   const treeCount=farmersOut.reduce((s,f)=>s+f.treeCount,0);
   await tables.updateRow({databaseId,tableId:"company_requests",rowId:request.$id,data:{status:"matched",matchedFarmerCount:farmersOut.length,matchedTreeCount:treeCount,matchedFarmerIds:JSON.stringify(farmersOut.map(f=>f.userId)),matchSummary:JSON.stringify(farmersOut)}});
   return res.json({ok:true,data:{farmerCount:farmersOut.length,treeCount,farmerTarget:Number(request.farmerTarget),treeTarget:Number(request.treeTarget),farmers:farmersOut}});
  }
  return res.json({ok:true,data:{farmers:farmers.map(({$id,$createdAt,$updatedAt,...r})=>({...r,id:$id,createdAt:r.createdAt||$createdAt})),parcels:parcels.map(({$id,...r})=>({...r,id:$id})),trees:trees.map(({$id,...r})=>({...r,id:$id})),companyRequests:companyRequests.map(({$id,...r})=>({...r,id:$id})),enquiries:[],publicSummary:summary}});
 }catch(e){error(e?.stack||e?.message||String(e));return res.json({ok:false,message:e?.message||"Admin records could not be loaded."},500);}
};