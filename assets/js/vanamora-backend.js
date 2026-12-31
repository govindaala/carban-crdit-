import { Client, Account, TablesDB, Storage, ID, Permission, Role } from "https://sdk.appwrite.io/web/30.1.0/index.js";
import {
  APPWRITE_ENDPOINT,
  APPWRITE_PROJECT_ID,
  APPWRITE_DATABASE_ID,
  APPWRITE_TABLES
} from "./appwrite-config.js";

const form = document.querySelector("#vanamora-farmer-form");
const statusBox = document.querySelector("#backend-status");

const client = new Client()
  .setEndpoint(APPWRITE_ENDPOINT)
  .setProject(APPWRITE_PROJECT_ID);

const account = new Account(client);
const tablesDB = new TablesDB(client);\nconst storage = new Storage(client);\nconst EVIDENCE_BUCKET = "vanamora_private";\n\nasync function uploadEvidence(file, userId, kind) {\n  if (!file) throw new Error("Both verification documents are required.");\n  if (file.size > 5 * 1024 * 1024) throw new Error("Each verification document must be 5 MB or smaller.");\n  const allowed = ["image/jpeg", "image/png", "image/webp", "application/pdf"];\n  if (!allowed.includes(file.type)) throw new Error("Upload a JPG, PNG, WEBP or PDF file.");\n  const extension = (file.name.split(".").pop() || "file").toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 8);\n  return storage.createFile({\n    bucketId: EVIDENCE_BUCKET, fileId: ID.unique(),\n    file: new File([file], `farmer-${userId}-${kind}-${Date.now()}.${extension}`, { type: file.type }),\n    permissions: [Permission.read(Role.user(userId))]\n  });\n}

function showStatus(message, isError = false) {
  if (!statusBox) return;
  statusBox.textContent = message;
  statusBox.style.display = "block";
  statusBox.style.color = isError ? "#9b2c2c" : "";
  statusBox.scrollIntoView({ behavior: "smooth", block: "center" });
}

function rowPermissions(userId) {
  const role = `user:${userId}`;
  return [`read("${role}")`];
}

async function createRow(tableId, data, userId) {
  return tablesDB.createRow({
    databaseId: APPWRITE_DATABASE_ID,
    tableId,
    rowId: ID.unique(),
    data,
    permissions: rowPermissions(userId)
  });
}

async function deleteCreatedRow(tableId, rowId) {
  if (!rowId) return;
  await tablesDB.deleteRow({
    databaseId: APPWRITE_DATABASE_ID,
    tableId,
    rowId
  });
}

function midpoint(value, map) {
  return Object.prototype.hasOwnProperty.call(map, value) ? map[value] : undefined;
}

if (form) {
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (!form.reportValidity()) return;

    const submit = form.querySelector('button[type="submit"]');
    const originalText = submit.textContent;
    submit.disabled = true;
    submit.textContent = "Submitting securely…";

    const createdRows = [];
    let authStage = "account-create";
    try {
      const get = (name) => form.elements.namedItem(name)?.value?.trim() || "";
      const email = get("email").toLowerCase();
      const password = String(form.elements.namedItem("password")?.value ?? "");
      const fullName = get("fullName");
      const phone = get("phone");\n      if (!form.elements.namedItem("documentConsent")?.checked) throw new Error("Document-processing consent is required.");\n      const landProof = form.elements.namedItem("landProof")?.files?.[0];\n      const bankProof = form.elements.namedItem("bankProof")?.files?.[0];\n      for (const file of [landProof, bankProof]) {\n        if (!file || file.size > 5 * 1024 * 1024 || !["image/jpeg","image/png","image/webp","application/pdf"].includes(file.type)) throw new Error("Upload both documents as JPG, PNG, WEBP or PDF files of 5 MB or less.");\n      }
      const district = get("district");
      const village = get("village");
      const state = get("state");

      // Appwrite's official Web SDK handles cross-site session fallback.
      try {
        await account.create({
          userId: ID.unique(),
          email,
          password,
          name: fullName
        });
      } catch (error) {
        // Do not silently try to sign in when the email already exists.
        // This previously hid duplicate-email cases behind a generic login error.
        if (error.code === 409) {
          const duplicate = new Error("This email is already registered. Use a different email for a new farmer account, or sign in through the existing account.");
          duplicate.code = 409;
          duplicate.type = error.type;
          throw duplicate;
        }
        throw error;
      }

      authStage = "email-session";
      await account.createEmailPasswordSession({ email, password });

      authStage = "session-check";
      const user = await account.get();

      authStage = "farmer-profile-save";
      const userId = user.$id;
      const panels = [...form.querySelectorAll(".form-panel")];
      const landFields = panels[1].querySelectorAll("input, select");
      const area = Number(landFields[0].value);
      const unit = landFields[1].value;
      const areaHectares = unit === "Acres" ? area * 0.404685642 : area;
      const treeGroups = [...form.querySelectorAll(".tree-entry")];
      const cropFields = panels[3].querySelectorAll("select");
      const checkboxes = panels[4].querySelectorAll('input[type="checkbox"]');
      const now = new Date().toISOString();

      const farmerRow = await createRow(APPWRITE_TABLES.farmers, {
        userId,
        fullName,
        phone,
        village,
        district,
        state,
        preferredLanguage: "hi",
        reviewStatus: "pending",
        createdAt: now
      }, userId);
      createdRows.push({ tableId: APPWRITE_TABLES.farmers, rowId: farmerRow.$id });

      const parcel = await createRow(APPWRITE_TABLES.parcels, {
        ownerUserId: userId,
        parcelLabel: `Farm - ${village}`,
        village,
        district,
        state,
        areaHectares,
        landUse: "agroforestry-farm",
        locationNote: [
          `Land relationship: ${landFields[2].value}`,
          `Irrigation: ${landFields[3].value}`,
          `Location note: ${landFields[4].value || "not provided"}`,
          `Tehsil/Block: ${get("tehsil") || "not provided"}`,
          `PIN: ${get("pinCode") || "not provided"}`,
          `Kharif: ${cropFields[0].value}`,
          `Rabi: ${cropFields[1].value}`,
          `Practice: ${cropFields[2].value}`,
          `Crop cycles: ${cropFields[3].value}`
        ].join("; "),
        verificationStatus: "pending",
        createdAt: now
      }, userId);
      createdRows.push({ tableId: APPWRITE_TABLES.parcels, rowId: parcel.$id });

      const ageMap = {
        "0–3 years": 1.5,
        "4–7 years": 5.5,
        "8–15 years": 11.5,
        "16–25 years": 20.5,
        "Above 25 years": 30
      };
      const heightMap = {
        "Below 5 ft": 0.75,
        "5–10 ft": 2.3,
        "10–20 ft": 4.6,
        "20–30 ft": 7.6,
        "Above 30 ft": 10.5
      };

      for (const entry of treeGroups) {
        const fields = entry.querySelectorAll("select, input");
        const species = fields[0].value === "Other" ? (fields[6]?.value?.trim() || "Other") : fields[0].value;
        const treeCount = Number(fields[1].value);
        const age = midpoint(fields[2].value, ageMap);
        const height = midpoint(fields[3].value, heightMap);
        const data = {
          ownerUserId: userId,
          parcelId: parcel.$id,
          species,
          treeCount,
          treeOrigin: fields[4]?.value || "planted",
          treeCategory: fields[5]?.value || "fruit-commercial",
          createdAt: now
        };
        if (age !== undefined) data.averageAgeYears = age;
        if (height !== undefined) data.averageHeightMetres = height;
        const treeArea = Number(fields[7]?.value || 0);
        if (treeArea > 0) data.treeAreaHectares = treeArea;
        const treeRow = await createRow(APPWRITE_TABLES.trees, data, userId);
        createdRows.push({ tableId: APPWRITE_TABLES.trees, rowId: treeRow.$id });
      }

      const consentRow = await createRow(APPWRITE_TABLES.consents, {
        ownerUserId: userId,
        consentVersion: "2026-12-30",
        dataCollection: true,
        projectContact: Boolean(checkboxes[1]?.checked),
        buyerAggregation: Boolean(checkboxes[2]?.checked),
        acceptedAt: now
      }, userId);
      createdRows.push({ tableId: APPWRITE_TABLES.consents, rowId: consentRow.$id });\n\n      authStage = "private-document-upload";\n      await uploadEvidence(landProof, userId, "land");\n      await uploadEvidence(bankProof, userId, "bank");

      form.reset();
      showStatus("Registration saved successfully. Your profile is pending review. You can now use the same email and password to sign in again. This registration does not guarantee project selection or carbon credits.");
    } catch (error) {
      const rollbackFailures = [];
      for (const row of createdRows.reverse()) {
        try {
          await deleteCreatedRow(row.tableId, row.rowId);
        } catch (rollbackError) {
          rollbackFailures.push(rollbackError.message || "cleanup failed");
        }
      }

      let message = error.message && /document|upload|5 MB|JPG|PNG|WEBP|PDF/i.test(error.message) ? error.message : "रजिस्ट्रेशन पूरा नहीं हो पाया। कृपया कुछ समय बाद दोबारा प्रयास करें।";
      if (error.code === 409) {
        message = "An account or registration with this email already exists. If this is your account, check your password and contact VANAMORA support for registration assistance.";
      }
      if (error.code === 401) message = "लॉगिन की पुष्टि नहीं हो सकी। कृपया ईमेल और पासवर्ड जाँचें।";
      if (error.code === 403) message = "रजिस्ट्रेशन अभी पूरा नहीं हो पाया। कृपया VANAMORA सहायता से संपर्क करें।";
      if (rollbackFailures.length) {
        message += " Some temporary records could not be cleaned up; please contact VANAMORA support before retrying.";
      }
      showStatus(message, true);
    } finally {
      submit.disabled = false;
      submit.textContent = originalText;
    }
  });
}
