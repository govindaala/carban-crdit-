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
function status(el, message, isError = false) {
  el.textContent = message;
  el.classList.remove("admin-hide", "admin-error");
  if (isError) el.classList.add("admin-error");
}
function cell(value) {
  const td = document.createElement("td");
  td.textContent = String(value ?? "—");
  return td;
}
function renderRows(target, rows, keys, emptyText) {
  const body = $(target);
  body.replaceChildren();
  if (!rows?.length) {
    const tr = document.createElement("tr"), td = document.createElement("td");
    td.colSpan = keys.length; td.textContent = emptyText; tr.append(td); body.append(tr); return;
  }
  for (const row of rows) {
    const tr = document.createElement("tr");
    for (const key of keys) tr.append(cell(row[key]));
    body.append(tr);
  }
}
function viewSavedCompanyMatch(request) {
  const out = $("matchResult");
  try {
    const list = JSON.parse(request.matchSummary || "[]");
    status(out, `Saved match for ${request.companyName}: ${list.length} approved farmers, ${Number(request.matchedTreeCount || 0)} trees. ${list.map((farmer) => farmer.name + " (" + farmer.village + ", " + farmer.district + ") — " + farmer.treeCount + " trees; " + (farmer.species || []).map((tree) => tree.name + ": " + tree.count).join(", ")).join("; ")}`);
  } catch { status(out, "Saved match details could not be read.", true); }
}
async function runCompanyMatch(id, button) {
  const out = $("matchResult");
  button.disabled = true;
  status(out, "Preparing a match using approved farmer records only…");
  try {
    const jwt = await account.createJWT();
    const execution = await functions.createExecution({
      functionId: FUNCTION_ID,
      path: "/?action=match-company-request&requestId=" + encodeURIComponent(id),
      method: "POST",
      async: false,
      headers: { "x-appwrite-user-jwt": jwt.jwt }
    });
    const payload = JSON.parse(execution.responseBody || "{}");
    if (execution.status !== "completed" || !payload.ok) throw new Error(payload.message || "Match failed.");
    const match = payload.data;
    status(out, `Match prepared: ${match.farmerCount} approved farmers and ${match.treeCount} trees. Target: ${match.farmerTarget} farmers / ${match.treeTarget} trees. ${match.treeCount >= match.treeTarget ? "Tree target reached or exceeded." : "Tree target shortfall: " + (match.treeTarget - match.treeCount) + ". More approved farmers may be required."} Selected farmers: ${match.farmers.map((farmer) => farmer.name + " (" + farmer.village + ", " + farmer.district + ") — " + farmer.treeCount + " trees").join("; ") || "No eligible approved farmers found."}`);
    await loadDashboard();
  } catch (exception) {
    status(out, "मैच तैयार नहीं हो पाया। कृपया कुछ समय बाद दोबारा प्रयास करें।", true);
  } finally { button.disabled = false; }
}
async function evidenceAction(fileId, action, button) {
  button.disabled = true;
  try {
    const jwt = await account.createJWT();
    const execution = await functions.createExecution({
      functionId: FUNCTION_ID,
      path: "/?action=" + action,
      method: "POST",
      body: JSON.stringify({ fileId }),
      async: false,
      headers: { "x-appwrite-user-jwt": jwt.jwt }
    });
    const payload = JSON.parse(execution.responseBody || "{}");
    if (execution.status !== "completed" || !payload.ok) throw new Error("Evidence action failed.");
    if (action === "evidence-token") {
      const url = APPWRITE_ENDPOINT + "/storage/buckets/vanamora_private/files/" + encodeURIComponent(fileId) + "/view?project=" + encodeURIComponent(APPWRITE_PROJECT_ID) + "&token=" + encodeURIComponent(payload.data.token);
      window.open(url, "_blank", "noopener,noreferrer");
    } else {
      await loadDashboard();
      status($("dashboardStatus"), "Verification file deleted from private storage.");
    }
  } catch {
    status($("dashboardStatus"), "दस्तावेज़ पर कार्रवाई पूरी नहीं हो सकी। कृपया दोबारा प्रयास करें।", true);
  } finally { button.disabled = false; }
}
function renderEvidence() {
  const body = $("evidenceRows");
  if (!body) return;
  body.replaceChildren();
  const files = currentData?.evidenceFiles || [];
  if (!files.length) { const tr = document.createElement("tr"), td = cell("No verification files uploaded yet."); td.colSpan = 5; tr.append(td); body.append(tr); return; }
  for (const file of files) {
    const tr = document.createElement("tr");
    tr.append(cell(file.name), cell(file.name.includes("-bank-") ? "Bank passbook" : "Land record"), cell(Math.round(Number(file.sizeOriginal || 0) / 1024) + " KB"), cell(file.createdAt ? new Date(file.createdAt).toLocaleString("en-IN") : "—"));
    const actions = document.createElement("td");
    const view = document.createElement("button"); view.type = "button"; view.className = "btn btn-outline btn-small"; view.textContent = "View securely"; view.addEventListener("click", () => evidenceAction(file.id, "evidence-token", view));
    const del = document.createElement("button"); del.type = "button"; del.className = "btn btn-primary btn-small"; del.style.marginLeft = "6px"; del.textContent = "Delete after verification"; del.addEventListener("click", () => { if (window.confirm("Confirm that you have verified and recorded the required details. Permanently delete this original file?")) evidenceAction(file.id, "evidence-delete", del); });
    actions.append(view, del); tr.append(actions); body.append(tr);
  }
}
\nfunction renderCompanyRequests() {
  const rows = currentData?.companyRequests || [];
  const body = $("companyRequestRows");
  if (!body) return;
  body.replaceChildren();
  if (!rows.length) {
    const tr = document.createElement("tr"), td = document.createElement("td");
    td.colSpan = 6; td.textContent = "No company requirements received yet."; tr.append(td); body.append(tr); return;
  }
  for (const request of rows) {
    const tr = document.createElement("tr");
    tr.append(
      cell(request.companyName),
      cell(request.contactName),
      cell(`${request.farmerTarget} farmers / ${request.treeTarget} trees`),
      cell([request.district, request.state].filter(Boolean).join(", ") || "Any location"),
      cell(request.status || "new")
    );
    const actionCell = document.createElement("td");
    const match = document.createElement("button");
    match.type = "button"; match.className = "btn btn-primary btn-small";
    match.textContent = request.status === "matched" ? "View saved match" : "Match approved farmers";
    match.addEventListener("click", () => request.status === "matched" ? viewSavedCompanyMatch(request) : runCompanyMatch(request.id, match));
    actionCell.append(match);
    if (request.email) {
      const mail = document.createElement("a");
      mail.className = "btn btn-outline btn-small"; mail.style.marginLeft = "6px";
      mail.textContent = "Prepare email";
      mail.href = "mailto:" + encodeURIComponent(request.email) + "?subject=" + encodeURIComponent("VANAMORA | Tree stewardship partnership") + "&body=" + encodeURIComponent("Dear " + (request.contactName || "Team") + ",\n\nThank you for your interest in VANAMORA. We are reviewing your requirements and will share a suitable proposal after verification.\n\nRegards,\nVANAMORA");
      actionCell.append(mail);
    }
    tr.append(actionCell); body.append(tr);
  }
}
async function reviewFarmer(id, nextStatus, button) {
  const label = nextStatus === "approved" ? "approve" : nextStatus === "rejected" ? "reject" : "reset";
  if (!window.confirm("Are you sure you want to " + label + " this farmer record?")) return;
  button.disabled = true;
  status($("dashboardStatus"), "Updating farmer review status…");
  try {
    const jwt = await account.createJWT();
    const execution = await functions.createExecution({
      functionId: FUNCTION_ID,
      path: "/?action=review-farmer&farmerId=" + encodeURIComponent(id),
      method: "POST",
      body: JSON.stringify({ status: nextStatus }),
      async: false,
      headers: { "x-appwrite-user-jwt": jwt.jwt }
    });
    const payload = JSON.parse(execution.responseBody || "{}");
    if (execution.status !== "completed" || !payload.ok) throw new Error(payload.message || "Review update failed.");
    await loadDashboard();
    status($("dashboardStatus"), "Farmer status updated to " + nextStatus + ".");
  } catch (exception) {
    status($("dashboardStatus"), "स्थिति अपडेट नहीं हो सकी। कृपया कुछ समय बाद दोबारा प्रयास करें।", true);
  } finally { button.disabled = false; }
}
function showFarmerDetails(id) {
  const farmer = (currentData?.farmers || []).find((item) => item.id === id);
  if (!farmer) return;
  const parcels = (currentData?.parcels || []).filter((item) => item.ownerUserId === farmer.userId);
  const parcelIds = new Set(parcels.map((item) => item.id));
  const trees = (currentData?.trees || []).filter((item) => item.ownerUserId === farmer.userId || parcelIds.has(item.parcelId));
  const dialog = $("farmerDetailDialog");
  const put = (key, value) => { const element = $(key); if (element) element.textContent = String(value ?? "—") || "—"; };
  put("detailName", farmer.fullName); put("detailPhone", farmer.phone); put("detailVillage", farmer.village);
  put("detailDistrict", farmer.district); put("detailState", farmer.state); put("detailLanguage", farmer.preferredLanguage);
  put("detailStatus", farmer.reviewStatus || "pending");
  put("detailRegistered", farmer.createdAt ? new Date(farmer.createdAt).toLocaleString("en-IN") : "—");
  put("detailUserId", farmer.userId);
  const parcelBody = $("detailParcelRows"); parcelBody.replaceChildren();
  for (const parcel of parcels) {
    const tr = document.createElement("tr");
    [parcel.parcelLabel, parcel.village, parcel.district, parcel.state, parcel.areaHectares, parcel.landUse, parcel.verificationStatus].forEach((value) => tr.append(cell(value)));
    parcelBody.append(tr);
  }
  if (!parcels.length) { const tr = document.createElement("tr"), td = cell("No land parcel linked"); td.colSpan = 7; tr.append(td); parcelBody.append(tr); }
  const treeBody = $("detailTreeRows"); treeBody.replaceChildren();
  for (const tree of trees) {
    const tr = document.createElement("tr");
    [tree.species, tree.treeCount, tree.averageAgeYears, tree.averageHeightMetres, tree.averageGirthCm, tree.treeOrigin, tree.treeCategory, tree.treeAreaHectares, tree.parcelId].forEach((value) => tr.append(cell(value)));
    treeBody.append(tr);
  }
  if (!trees.length) { const tr = document.createElement("tr"), td = cell("No tree groups linked"); td.colSpan = 9; tr.append(td); treeBody.append(tr); }
  dialog.showModal();
}
function renderFarmers() {
  const query = $("farmerSearch").value.trim().toLowerCase();
  const filter = $("statusFilter").value;
  const rows = (currentData?.farmers || []).filter((item) =>
    (!filter || String(item.reviewStatus || "pending").toLowerCase() === filter) &&
    (!query || [item.fullName, item.phone, item.village, item.district].some((value) => String(value || "").toLowerCase().includes(query)))
  );
  const body = $("farmerRows"); body.replaceChildren();
  if (!rows.length) { const tr = document.createElement("tr"), td = cell("No matching farmer registrations."); td.colSpan = 7; tr.append(td); body.append(tr); return; }
  for (const farmer of rows) {
    const tr = document.createElement("tr");
    [farmer.fullName, farmer.phone, farmer.village, farmer.district, farmer.createdAt ? new Date(farmer.createdAt).toLocaleDateString("en-IN") : "—", farmer.reviewStatus || "pending"].forEach((value) => tr.append(cell(value)));
    const actions = document.createElement("td");
    const details = document.createElement("button");
    details.type = "button"; details.className = "btn btn-outline btn-small"; details.textContent = "View details";
    details.addEventListener("click", () => showFarmerDetails(farmer.id)); actions.append(details);
    const approve = document.createElement("button");
    approve.type = "button"; approve.className = "btn btn-primary btn-small"; approve.style.marginLeft = "5px";
    approve.textContent = farmer.reviewStatus === "approved" ? "Approved" : "Approve";
    approve.disabled = farmer.reviewStatus === "approved";
    approve.addEventListener("click", () => reviewFarmer(farmer.id, "approved", approve)); actions.append(approve);
    const reject = document.createElement("button");
    reject.type = "button"; reject.className = "btn btn-outline btn-small"; reject.style.marginLeft = "5px";
    reject.textContent = farmer.reviewStatus === "rejected" ? "Rejected" : "Reject";
    reject.disabled = farmer.reviewStatus === "rejected";
    reject.addEventListener("click", () => reviewFarmer(farmer.id, "rejected", reject)); actions.append(reject);
    tr.append(actions); body.append(tr);
  }
}
async function loadDashboard() {
  $("refreshBtn").disabled = true;
  status($("dashboardStatus"), "Loading private Appwrite records…");
  try {
    const jwt = await account.createJWT();
    const execution = await functions.createExecution({
      functionId: FUNCTION_ID,
      body: JSON.stringify({ action: "dashboard" }),
      async: false,
      headers: { "x-appwrite-user-jwt": jwt.jwt }
    });
    const payload = JSON.parse(execution.responseBody || "{}");
    if (execution.status !== "completed" || !payload.ok) throw new Error(payload.message || "Unable to load dashboard.");
    currentData = payload.data;
    $("totalFarmers").textContent = payload.data.farmers.length;
    $("pendingFarmers").textContent = payload.data.farmers.filter((item) => (item.reviewStatus || "pending") === "pending").length;
    $("totalParcels").textContent = payload.data.parcels.length;
    $("totalTrees").textContent = payload.data.trees.length;
    renderFarmers();
    renderCompanyRequests();
    renderRows("parcelRows", payload.data.parcels.map((item) => ({ parcelLabel: item.parcelLabel, village: item.village, district: item.district, areaHectares: item.areaHectares, verificationStatus: item.verificationStatus || "pending" })), ["parcelLabel", "village", "district", "areaHectares", "verificationStatus"], "No land parcels yet.");
    renderRows("treeRows", payload.data.trees.map((item) => ({ species: item.species, treeCount: item.treeCount, averageAgeYears: item.averageAgeYears, averageHeightMetres: item.averageHeightMetres, parcelId: item.parcelId })), ["species", "treeCount", "averageAgeYears", "averageHeightMetres", "parcelId"], "No tree groups yet.");
    renderRows("enquiryRows", (payload.data.enquiries || []).map((item) => ({ name: item.name, email: item.email, category: item.category, subject: item.subject, message: item.message, createdAt: item.createdAt ? new Date(item.createdAt).toLocaleString("en-IN") : "—", status: item.status || "new" })), ["name", "email", "category", "subject", "message", "createdAt", "status"], "No enquiries received yet.");
    $("totalEnquiries").textContent = (payload.data.enquiries || []).length;
    renderRows("companyRows", (payload.data.companies || []).map(x => ({companyName:x.companyName,email:x.email,emailDomain:x.emailDomain,verificationStatus:x.verificationStatus,createdAt:x.createdAt})), ["companyName","email","emailDomain","verificationStatus","createdAt"], "No company profiles yet.");
    renderRows("projectRows", (payload.data.projects || []).map(x => ({projectName:x.projectName,companyId:x.companyId,projectType:x.projectType,location:[x.district,x.state].filter(Boolean).join(", "),status:x.status,treeTarget:x.treeTarget})), ["projectName","companyId","projectType","location","status","treeTarget"], "No projects yet.");
    renderRows("projectFarmerRows", (payload.data.projectFarmers || []).map(x => ({projectId:x.projectId,farmerId:x.farmerId,allocatedTreeCount:x.allocatedTreeCount,allocationStatus:x.allocationStatus,joinedAt:x.joinedAt})), ["projectId","farmerId","allocatedTreeCount","allocationStatus","joinedAt"], "No farmer allocations yet.");
    renderRows("paymentRows", (payload.data.payments || []).map(x => ({projectId:x.projectId,farmerId:x.farmerId,amountPaise:x.amountPaise,paymentStatus:x.paymentStatus,paidAt:x.paidAt,transactionReference:x.transactionReference})), ["projectId","farmerId","amountPaise","paymentStatus","paidAt","transactionReference"], "No payment records yet.");
    renderRows("monitoringRows", (payload.data.monitoring || []).map(x => ({farmerId:x.farmerId,monitoringDate:x.monitoringDate,treesChecked:x.treesChecked,treesAlive:x.treesAlive,treesDead:x.treesDead,condition:x.condition})), ["farmerId","monitoringDate","treesChecked","treesAlive","treesDead","condition"], "No monitoring records yet.");
    renderRows("agreementRows", (payload.data.agreements || []).map(x => ({agreementNumber:x.agreementNumber,title:x.title,companyId:x.companyId,projectId:x.projectId,status:x.status,acceptedAt:x.acceptedAt})), ["agreementNumber","title","companyId","projectId","status","acceptedAt"], "No agreements yet.");
    renderRows("documentRows", (payload.data.documents || []).map(x => ({title:x.title,documentType:x.documentType,owner:[x.ownerType,x.ownerId].filter(Boolean).join(": "),storageFileId:x.storageFileId,status:x.status,issuedAt:x.issuedAt})), ["title","documentType","owner","storageFileId","status","issuedAt"], "No documents or certificates yet.");
    renderRows("emailLogRows", (payload.data.emailLogs || []).map(x => ({recipientEmail:x.recipientEmail,templateKey:x.templateKey,subject:x.subject,deliveryStatus:x.deliveryStatus,sentAt:x.sentAt})), ["recipientEmail","templateKey","subject","deliveryStatus","sentAt"], "No email logs yet.");
    renderRows("auditLogRows", (payload.data.auditLogs || []).map(x => ({actor:x.actorEmail || x.actorUserId,action:x.action,resourceType:x.resourceType,resourceId:x.resourceId,createdAt:x.createdAt})), ["actor","action","resourceType","resourceId","createdAt"], "No audit events yet.");
    renderRows("carbonProjectRows", (payload.data.carbonProjects || []).map(x => ({projectName:x.projectName,registry:x.registry,methodology:x.methodology,projectStatus:x.projectStatus,issuedCredits:x.issuedCredits})), ["projectName","registry","methodology","projectStatus","issuedCredits"], "No carbon projects yet.");
    renderEvidence();\n    renderRows("carbonMeasurementRows", (payload.data.carbonMeasurements || []).map(x => ({carbonProjectId:x.carbonProjectId,measurementDate:x.measurementDate,treeCount:x.treeCount,co2eEstimateKg:x.co2eEstimateKg,verificationStatus:x.verificationStatus})), ["carbonProjectId","measurementDate","treeCount","co2eEstimateKg","verificationStatus"], "No carbon measurements yet.");

    status($("dashboardStatus"), "Data refreshed successfully.");
  } catch (exception) {
    status($("dashboardStatus"), "डैशबोर्ड अभी लोड नहीं हो पा रहा है। हमारी तकनीकी टीम समस्या ठीक कर रही है। कृपया कुछ समय बाद दोबारा प्रयास करें।", true);
  } finally { $("refreshBtn").disabled = false; }
}

status($("loginStatus"), "Admin login script loaded. Enter credentials to continue.");
$("loginForm").addEventListener("submit", async (event) => {
  event.preventDefault();
  const email = $("adminEmail").value.trim().toLowerCase();
  const password = String($("adminPassword").value ?? "");
  const button = event.currentTarget.querySelector('button[type="submit"]');
  button.disabled = true;
  try {
    if (!email || !password) throw new Error("Enter the administrator email and password.");
    await setup();
    status($("loginStatus"), "Checking existing Appwrite session…");
    let user = null;
    try { user = await account.get(); } catch {}
    if (user && user.email.toLowerCase() !== email) {
      try { await account.deleteSession("current"); } catch {}
      user = null;
    }
    if (!user) {
      status($("loginStatus"), "Signing in to Appwrite…");
      await account.createEmailPasswordSession(email, password);
      user = await account.get();
    }
    if (user.email.toLowerCase() !== "gvndaala@gmail.com") {
      try { await account.deleteSession("current"); } catch {}
      throw new Error("This account is not approved for VANAMORA administration.");
    }
    $("loginPanel").classList.add("admin-hide");
    $("dashboard").classList.remove("admin-hide");
    $("logoutBtn").classList.remove("admin-hide");
    await loadDashboard();
  } catch (exception) {
    status($("loginStatus"), "लॉगिन नहीं हो पाया। ईमेल और पासवर्ड जाँचें या कुछ समय बाद दोबारा प्रयास करें।", true);
  } finally { button.disabled = false; $("adminPassword").value = ""; }
});
$("logoutBtn").addEventListener("click", async () => { try { await account.deleteSession("current"); } catch {} location.reload(); });
$("refreshBtn").addEventListener("click", loadDashboard);
$("farmerSearch").addEventListener("input", renderFarmers);
$("statusFilter").addEventListener("change", renderFarmers);
$("exportBtn").addEventListener("click", () => {
  const rows = currentData?.farmers || [];
  const headers = ["fullName", "phone", "village", "district", "state", "reviewStatus", "createdAt"];
  const quote = (value) => '"' + String(value ?? "").replace(/"/g, '""') + '"';
  const csv = [headers.join(","), ...rows.map((row) => headers.map((header) => quote(row[header])).join(","))].join("\r\n");
  const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
  const link = document.createElement("a"); link.href = url; link.download = "vanamora-farmers.csv"; link.click(); URL.revokeObjectURL(url);
});
