const APPWRITE_ENDPOINT = "https://sgp.cloud.appwrite.io/v1";
const APPWRITE_PROJECT_ID = "6b2fe26f003dbdd35e3a";

const FUNCTION_ID = "vanamora-admin-api";
const $ = (id) => document.getElementById(id);
let account, functions, currentData = null;

async function setup() {
  const mod = await import("https://cdn.jsdelivr.net/npm/appwrite@17.0.0/+esm");
  const client = new mod.Client().setEndpoint(APPWRITE_ENDPOINT).setProject(APPWRITE_PROJECT_ID);
  account = new mod.Account(client);
  functions = new mod.Functions(client);
}
function status(el, message, error=false) { el.textContent=message; el.classList.remove("admin-hide","admin-error"); if(error) el.classList.add("admin-error"); }
function cell(value) { const td=document.createElement("td"); td.textContent=String(value??"—"); return td; }
function renderRows(target, rows, keys, emptyText) {
  const body=$(target); body.replaceChildren();
  if(!rows?.length){const tr=document.createElement("tr"),td=document.createElement("td");td.colSpan=keys.length;td.textContent=emptyText;tr.append(td);body.append(tr);return;}
  for(const row of rows){const tr=document.createElement("tr");for(const key of keys)tr.append(cell(row[key]));body.append(tr);}
}
function renderCompanyRequests(){const rows=currentData?.companyRequests||[];const body=$("companyRequestRows");if(!body)return;body.replaceChildren();if(!rows.length){const tr=document.createElement("tr"),td=document.createElement("td");td.colSpan=6;td.textContent="No company requirements received yet.";tr.append(td);body.append(tr);return;}for(const r of rows){const tr=document.createElement("tr");tr.append(cell(r.companyName),cell(r.contactName),cell(`${r.farmerTarget} farmers / ${r.treeTarget} trees`),cell([r.district,r.state].filter(Boolean).join(", ")||"Any location"),cell(r.status||"new"));const td=document.createElement("td"),match=document.createElement("button");match.className="btn btn-primary btn-small";match.textContent=r.status==="matched"?"View saved match":"Random match";match.addEventListener("click",()=>r.status==="matched"?viewSavedCompanyMatch(r):runCompanyMatch(r.id,match));td.append(match);if(r.email){const mail=document.createElement("a");mail.className="btn btn-outline btn-small";mail.style.marginLeft="6px";mail.textContent="Prepare email";mail.href="mailto:"+encodeURIComponent(r.email)+"?subject="+encodeURIComponent("VANAMORA | Tree stewardship partnership")+"&body="+encodeURIComponent("Dear "+(r.contactName||"Team")+",\n\nThank you for your interest in VANAMORA. We are reviewing your requirements and will share a suitable farmer and tree stewardship proposal after verification.\n\nRegards,\nVANAMORA");td.append(mail);}tr.append(td);body.append(tr);}}
function viewSavedCompanyMatch(r){const out=$("matchResult");try{const list=JSON.parse(r.matchSummary||"[]");status(out,`Saved match for ${r.companyName}: ${list.length} farmers, ${Number(r.matchedTreeCount||0)} trees. ${list.map(f=>f.name+" ("+f.village+", "+f.district+") — "+f.treeCount+" trees ["+(f.reviewStatus||"pending")+"]; "+(f.species||[]).map(t=>t.name+": "+t.count).join(", ")).join("; ")}`);}catch{status(out,"Saved match details could not be read.",true);}}
async function runCompanyMatch(id,button){const out=$("matchResult");button.disabled=true;status(out,"Preparing random match from current farmer records…");try{const jwt=await account.createJWT();const execution=await functions.createExecution({functionId:FUNCTION_ID,path:"/?action=match-company-request&requestId="+encodeURIComponent(id),method:"POST",async:false,headers:{"x-appwrite-user-jwt":jwt.jwt}});const p=JSON.parse(execution.responseBody||"{}");if(execution.status!=="completed"||!p.ok)throw new Error(p.message||"Match failed");const m=p.data;status(out,`Match prepared: ${m.farmerCount} farmers and ${m.treeCount} trees. Target: ${m.farmerTarget} farmers / ${m.treeTarget} trees. ${m.treeCount>=m.treeTarget?"Tree target reached or exceeded.":"Tree target shortfall: "+(m.treeTarget-m.treeCount)+". Add more available farmers or adjust the request."} Selected farmers: ${m.farmers.map(f=>f.name+" ("+f.village+", "+f.district+") — "+f.treeCount+" trees ["+(f.reviewStatus||"pending")+"]; "+(f.species||[]).map(t=>t.name+": "+t.count).join(", ")).join("; ")}`);await loadDashboard();}catch(e){status(out,e.message||"Could not create match.",true);}finally{button.disabled=false;}}
function showFarmerDetails(id) {
  const f=(currentData?.farmers||[]).find(x=>x.id===id); if(!f)return;
  const parcels=(currentData?.parcels||[]).filter(x=>x.ownerUserId===f.userId);
  const parcelIds=new Set(parcels.map(x=>x.id));
  const trees=(currentData?.trees||[]).filter(x=>x.ownerUserId===f.userId||parcelIds.has(x.parcelId));
  const dlg=$("farmerDetailDialog"), put=(key,value)=>{const el=$(key);if(el)el.textContent=String(value??"—")||"—";};
  put("detailName",f.fullName);put("detailPhone",f.phone);put("detailVillage",f.village);put("detailDistrict",f.district);put("detailState",f.state);put("detailLanguage",f.preferredLanguage);put("detailStatus",f.reviewStatus||"pending");put("detailRegistered",f.createdAt?new Date(f.createdAt).toLocaleString("en-IN"):"—");put("detailUserId",f.userId);
  const pb=$("detailParcelRows");pb.replaceChildren();
  for(const p of parcels){const tr=document.createElement("tr");[p.parcelLabel,p.village,p.district,p.state,p.areaHectares,p.landUse,p.verificationStatus].forEach(v=>tr.append(cell(v)));pb.append(tr);}
  if(!parcels.length){const tr=document.createElement("tr"),td=cell("No land parcel linked");td.colSpan=7;tr.append(td);pb.append(tr);}
  const tb=$("detailTreeRows");tb.replaceChildren();
  for(const t of trees){const tr=document.createElement("tr");[t.species,t.treeCount,t.averageAgeYears,t.averageHeightMetres,t.averageGirthCm,t.treeOrigin,t.treeCategory,t.treeAreaHectares,t.parcelId].forEach(v=>tr.append(cell(v)));tb.append(tr);}
  if(!trees.length){const tr=document.createElement("tr"),td=cell("No tree groups linked");td.colSpan=9;tr.append(td);tb.append(tr);}
  dlg.showModal();
}
function renderFarmers() {
  const q=$("farmerSearch").value.trim().toLowerCase(), state=$("statusFilter").value;
  const rows=(currentData?.farmers||[]).filter(r=>(!state||String(r.reviewStatus||"pending").toLowerCase()===state)&&(!q||[r.fullName,r.phone,r.village,r.district].some(v=>String(v||"").toLowerCase().includes(q))));
  const body=$("farmerRows");body.replaceChildren();
  if(!rows.length){const tr=document.createElement("tr"),td=cell("No matching farmer registrations.");td.colSpan=7;tr.append(td);body.append(tr);return;}
  for(const r of rows){const tr=document.createElement("tr");[r.fullName,r.phone,r.village,r.district,r.createdAt?new Date(r.createdAt).toLocaleDateString("en-IN"):"—",r.reviewStatus||"pending"].forEach(v=>tr.append(cell(v)));const td=document.createElement("td"),b=document.createElement("button");b.type="button";b.className="btn btn-outline btn-small";b.textContent="View full details";b.addEventListener("click",()=>showFarmerDetails(r.id));td.append(b);tr.append(td);body.append(tr);}
}
async function loadDashboard() {
  $("refreshBtn").disabled=true; status($("dashboardStatus"),"Loading private Appwrite records…");
  try {
    const jwt=await account.createJWT();
    const execution=await functions.createExecution({functionId:FUNCTION_ID,body:JSON.stringify({action:"dashboard"}),async:false,headers:{"x-appwrite-user-jwt":jwt.jwt}});
    const payload=JSON.parse(execution.responseBody||"{}");
    if(execution.status!=="completed"||!payload.ok)throw new Error(payload.message||"Unable to load dashboard.");
    currentData=payload.data;
    $("totalFarmers").textContent=payload.data.farmers.length;
    $("pendingFarmers").textContent=payload.data.farmers.filter(r=>(r.reviewStatus||"pending")==="pending").length;
    $("totalParcels").textContent=payload.data.parcels.length;
    $("totalTrees").textContent=payload.data.trees.length;
    renderFarmers();
    renderCompanyRequests();
    renderRows("parcelRows",payload.data.parcels.map(r=>({parcelLabel:r.parcelLabel,village:r.village,district:r.district,areaHectares:r.areaHectares,verificationStatus:r.verificationStatus||"pending"})),["parcelLabel","village","district","areaHectares","verificationStatus"],"No land parcels yet.");
    renderRows("treeRows",payload.data.trees.map(r=>({species:r.species,treeCount:r.treeCount,averageAgeYears:r.averageAgeYears,averageHeightMetres:r.averageHeightMetres,parcelId:r.parcelId})),["species","treeCount","averageAgeYears","averageHeightMetres","parcelId"],"No tree groups yet.");
    renderRows("enquiryRows",payload.data.enquiries.map(r=>({name:r.name,email:r.email,category:r.category,subject:r.subject,message:r.message,createdAt:r.createdAt?new Date(r.createdAt).toLocaleString("en-IN"):"—",status:r.status||"new"})),["name","email","category","subject","message","createdAt","status"],"No enquiries received yet.");
    $("totalEnquiries").textContent=payload.data.enquiries.length;
    status($("dashboardStatus"),"Data refreshed successfully.");
  } catch(error) { console.error(error); status($("dashboardStatus"),error.message||"Dashboard could not load.",true); }
  finally { $("refreshBtn").disabled=false; }
}
status($("loginStatus"),"Admin login script loaded. Enter credentials to continue.");
$("loginForm").addEventListener("submit",async e=>{
  e.preventDefault();const email=$("adminEmail").value.trim().toLowerCase();const passwordInput=$("adminPassword");const password=String(passwordInput.value ?? "");const btn=e.currentTarget.querySelector('button[type="submit"]');btn.disabled=true;
  try {
    if(!email) throw new Error("Please enter the administrator email address.");
    if(!password) throw new Error("Password box is empty. Type the new Appwrite user password here, then tap Secure sign in.");
    await setup();
    status($("loginStatus"),"Checking existing Appwrite session…");
    let user=null;
    try { user=await account.get(); } catch { /* No usable session in this browser; sign in below. */ }
    if(user && user.email.toLowerCase()!==email){
      try { await account.deleteSession("current"); } catch {}
      user=null;
    }
    if(!user){
      status($("loginStatus"),"Signing in to Appwrite…");
      await account.createEmailPasswordSession(email,password);
      user=await account.get();
    }
    if(user.email.toLowerCase()!=="gvndaala@gmail.com"){
      try { await account.deleteSession("current"); } catch {}
      throw new Error("This account is not approved for VANAMORA administration.");
    }
    $("loginPanel").classList.add("admin-hide");$("dashboard").classList.remove("admin-hide");$("logoutBtn").classList.remove("admin-hide");await loadDashboard();
  }catch(error){console.error("VANAMORA admin sign-in error:",{message:error?.message,code:error?.code,type:error?.type});status($("loginStatus"),error.message||"Sign in failed.",true);}
  finally{btn.disabled=false;$("adminPassword").value="";}
});
$("logoutBtn").addEventListener("click",async()=>{try{await account.deleteSession("current");}catch{}location.reload();});
$("refreshBtn").addEventListener("click",loadDashboard);
$("farmerSearch").addEventListener("input",renderFarmers);$("statusFilter").addEventListener("change",renderFarmers);
$("exportBtn").addEventListener("click",()=>{const rows=currentData?.farmers||[],headers=["fullName","phone","village","district","state","reviewStatus","createdAt"];const quote=v=>'"'+String(v??"").replace(/"/g,'""')+'"';const csv=[headers.join(","),...rows.map(r=>headers.map(h=>quote(r[h])).join(","))].join("\r\n");const url=URL.createObjectURL(new Blob([csv],{type:"text/csv;charset=utf-8"}));const a=document.createElement("a");a.href=url;a.download="vanamora-farmers.csv";a.click();URL.revokeObjectURL(url);});