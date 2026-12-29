const APPWRITE_ENDPOINT = "https://cloud.appwrite.io/v1";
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
function renderFarmers() {
  const q=$("farmerSearch").value.trim().toLowerCase(), state=$("statusFilter").value;
  const rows=(currentData?.farmers||[]).filter(r=>(!state||String(r.reviewStatus||"pending").toLowerCase()===state)&&(!q||[r.fullName,r.phone,r.village,r.district].some(v=>String(v||"").toLowerCase().includes(q))));
  renderRows("farmerRows",rows.map(r=>({fullName:r.fullName,phone:r.phone,village:r.village,district:r.district,createdAt:r.createdAt?new Date(r.createdAt).toLocaleDateString("en-IN"):"—",reviewStatus:r.reviewStatus||"pending"})),["fullName","phone","village","district","createdAt","reviewStatus"],"No matching farmer registrations.");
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
    status($("loginStatus"),"Password field received. Sending sign-in request to Appwrite…");
    const response = await fetch(`${APPWRITE_ENDPOINT}/account/sessions/email`, {
      method: "POST",
      credentials: "include",
      headers: {
        "Content-Type": "application/json",
        "X-Appwrite-Project": APPWRITE_PROJECT_ID
      },
      body: JSON.stringify({ email, password })
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) {
      const detail = result.message || `Appwrite sign-in failed (HTTP ${response.status}).`;
      throw new Error(detail);
    }
    await setup();
    const user=await account.get();
    if(user.email.toLowerCase()!=="gvndaala@gmail.com"){await account.deleteSession("current");throw new Error("This account is not approved for VANAMORA administration.");}
    $("loginPanel").classList.add("admin-hide");$("dashboard").classList.remove("admin-hide");$("logoutBtn").classList.remove("admin-hide");await loadDashboard();
  }catch(error){console.error("VANAMORA admin sign-in error:",{message:error?.message,code:error?.code,type:error?.type});status($("loginStatus"),error.message||"Sign in failed.",true);}
  finally{btn.disabled=false;$("adminPassword").value="";}
});
$("logoutBtn").addEventListener("click",async()=>{try{await account.deleteSession("current");}catch{}location.reload();});
$("refreshBtn").addEventListener("click",loadDashboard);
$("farmerSearch").addEventListener("input",renderFarmers);$("statusFilter").addEventListener("change",renderFarmers);
$("exportBtn").addEventListener("click",()=>{const rows=currentData?.farmers||[],headers=["fullName","phone","village","district","state","reviewStatus","createdAt"];const quote=v=>'"'+String(v??"").replace(/"/g,'""')+'"';const csv=[headers.join(","),...rows.map(r=>headers.map(h=>quote(r[h])).join(","))].join("\r\n");const url=URL.createObjectURL(new Blob([csv],{type:"text/csv;charset=utf-8"}));const a=document.createElement("a");a.href=url;a.download="vanamora-farmers.csv";a.click();URL.revokeObjectURL(url);});