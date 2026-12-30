import { Client, Account, TablesDB, Query } from "https://sdk.appwrite.io/web/30.1.0/index.js";
import { APPWRITE_ENDPOINT, APPWRITE_PROJECT_ID, APPWRITE_DATABASE_ID, APPWRITE_TABLES } from "./appwrite-config.js";

const client = new Client().setEndpoint(APPWRITE_ENDPOINT).setProject(APPWRITE_PROJECT_ID);
const account = new Account(client);
const db = new TablesDB(client);
const $ = (id) => document.getElementById(id);
const loginForm = $("farmerLoginForm");

function status(message, isError=false) {
  const box = $("loginStatus") || $("dashboardStatus");
  if (!box) return;
  box.textContent = message;
  box.classList.toggle("error", isError);
  box.classList.toggle("portal-error", isError);
  box.style.display = "block";
}
function safe(value) { return String(value ?? "—"); }
function addCell(row, value) {
  const td = document.createElement("td");
  td.textContent = safe(value);
  row.append(td);
}
function addDetail(container, label, value) {
  const item = document.createElement("div");
  item.className = "portal-item";
  const small = document.createElement("small");
  small.textContent = label;
  const strong = document.createElement("strong");
  strong.textContent = safe(value);
  item.append(small, strong);
  container.append(item);
}
async function rowsFor(tableId, ownerField, userId) {
  const response = await db.listRows({
    databaseId: APPWRITE_DATABASE_ID,
    tableId,
    queries: [Query.equal(ownerField, [userId]), Query.limit(100)]
  });
  return response.rows || [];
}
async function loadDashboard() {
  const user = await account.get();
  const [profiles, parcels, trees] = await Promise.all([
    rowsFor(APPWRITE_TABLES.farmers, "userId", user.$id),
    rowsFor(APPWRITE_TABLES.parcels, "ownerUserId", user.$id),
    rowsFor(APPWRITE_TABLES.trees, "ownerUserId", user.$id)
  ]);
  if (!profiles.length) throw new Error("इस ईमेल से कोई किसान प्रोफाइल जुड़ी नहीं मिली। यदि आपने रजिस्ट्रेशन किया था लेकिन वह पूरा नहीं हुआ, तो VANAMORA सहायता से संपर्क करें।");
  const profile = profiles[0];
  $("welcomeName").textContent = "नमस्ते, " + safe(profile.fullName);
  const details = $("profileDetails");
  details.replaceChildren();
  [["Mobile",profile.phone],["Village",profile.village],["District",profile.district],["State",profile.state],["Registration status",profile.reviewStatus || "pending"],["Registered on",profile.createdAt ? new Date(profile.createdAt).toLocaleDateString("en-IN") : "—"]].forEach(([k,v])=>addDetail(details,k,v));
  $("parcelCount").textContent = parcels.length;
  $("treeGroupCount").textContent = trees.length;
  $("treeCount").textContent = trees.reduce((sum,row)=>sum + Number(row.treeCount || 0),0);
  const parcelBody = $("parcelRows"); parcelBody.replaceChildren();
  if (!parcels.length) { const tr=document.createElement("tr"); addCell(tr,"No land parcel records"); tr.firstChild.colSpan=4; parcelBody.append(tr); }
  for (const p of parcels) { const tr=document.createElement("tr"); [p.parcelLabel,p.village,p.areaHectares,p.verificationStatus || "pending"].forEach(v=>addCell(tr,v)); parcelBody.append(tr); }
  const treeBody = $("treeRows"); treeBody.replaceChildren();
  if (!trees.length) { const tr=document.createElement("tr"); addCell(tr,"No tree records"); tr.firstChild.colSpan=4; treeBody.append(tr); }
  for (const t of trees) { const tr=document.createElement("tr"); [t.species,t.treeCount,t.averageAgeYears,t.averageHeightMetres].forEach(v=>addCell(tr,v)); treeBody.append(tr); }
  $("dashboardContent").hidden = false;
  status("आप सुरक्षित रूप से लॉगिन हैं। आपकी जानकारी लोड हो गई है।");
}

if (loginForm) {
  loginForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    const button = loginForm.querySelector('button[type="submit"]');
    button.disabled = true;
    try {
      const email = $("email").value.trim().toLowerCase();
      const password = $("password").value;
      try { await account.deleteSession({ sessionId: "current" }); } catch {}
      await account.createEmailPasswordSession({ email, password });
      location.href = "farmer-dashboard.html";
    } catch (error) {
      console.error("Farmer login failed:", error);
      status(error.message || "लॉगिन नहीं हो पाया। ईमेल और पासवर्ड जांचें।", true);
    } finally {
      button.disabled = false;
    }
  });
} else if ($("dashboardContent")) {
  loadDashboard().catch(error => {
    console.error("Farmer dashboard failed:", error);
    status(error.message || "Dashboard लोड नहीं हो पाया। कृपया दोबारा लॉगिन करें।", true);
  });
}
$("logoutBtn")?.addEventListener("click", async () => {
  try { await account.deleteSession({ sessionId: "current" }); } catch {}
  location.href = "farmer-login.html";
});
