import {
  APPWRITE_ENDPOINT,
  APPWRITE_PROJECT_ID,
  APPWRITE_DATABASE_ID,
  APPWRITE_TABLES
} from "./appwrite-config.js";

const form = document.querySelector("#vanamora-farmer-form");
const statusBox = document.querySelector("#backend-status");

function showStatus(message, isError = false) {
  if (!statusBox) return;
  statusBox.textContent = message;
  statusBox.style.display = "block";
  statusBox.style.color = isError ? "#9b2c2c" : "";
  statusBox.scrollIntoView({ behavior: "smooth", block: "center" });
}

async function appwrite(path, options = {}) {
  const response = await fetch(`${APPWRITE_ENDPOINT}${path}`, {
    method: options.method || "GET",
    credentials: "include",
    headers: {
      "X-Appwrite-Project": APPWRITE_PROJECT_ID,
      "Content-Type": "application/json",
      ...(options.headers || {})
    },
    body: options.body ? JSON.stringify(options.body) : undefined
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(payload.message || "Appwrite request failed.");
    error.status = response.status;
    error.type = payload.type;
    throw error;
  }
  return payload;
}

function rowPermissions(userId) {
  const role = `user:${userId}`;
  return [`read("${role}")`, `update("${role}")`, `delete("${role}")`];
}

async function createRow(tableId, data, userId) {
  return appwrite(
    `/tablesdb/${APPWRITE_DATABASE_ID}/tables/${tableId}/rows`,
    {
      method: "POST",
      body: {
        rowId: "unique()",
        data,
        permissions: rowPermissions(userId)
      }
    }
  );
}

async function deleteCreatedRow(tableId, rowId) {
  if (!rowId) return;
  await appwrite(
    `/tablesdb/${APPWRITE_DATABASE_ID}/tables/${tableId}/rows/${encodeURIComponent(rowId)}`,
    { method: "DELETE" }
  );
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
      const phone = get("phone");
      const district = get("district");
      const village = get("village");
      const state = get("state");

      // Create an account; if it already exists, sign in with the supplied credentials.
      try {
        await appwrite("/account", {
          method: "POST",
          body: { userId: "unique()", email, password, name: fullName }
        });
      } catch (error) {
        if (error.status !== 409) throw error;
      }

      authStage = "email-session";
      await appwrite("/account/sessions/email", {
        method: "POST",
        body: { email, password }
      });
      authStage = "session-check";
      const user = await appwrite("/account");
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
        const species = fields[0].value;
        const treeCount = Number(fields[1].value);
        const age = midpoint(fields[2].value, ageMap);
        const height = midpoint(fields[3].value, heightMap);
        const data = {
          ownerUserId: userId,
          parcelId: parcel.$id,
          species,
          treeCount,
          createdAt: now
        };
        if (age !== undefined) data.averageAgeYears = age;
        if (height !== undefined) data.averageHeightMetres = height;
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
      createdRows.push({ tableId: APPWRITE_TABLES.consents, rowId: consentRow.$id });

      form.reset();
      showStatus("Registration saved successfully. Your profile is pending review. You can now use the same email and password to sign in again. This registration does not guarantee project selection or carbon credits.");
    } catch (error) {
      console.error("Vanamora registration error:", error);
      // Roll back rows created during this attempt so a temporary failure
      // does not leave a half-finished registration that blocks retry.
      const rollbackFailures = [];
      for (const row of createdRows.reverse()) {
        try {
          await deleteCreatedRow(row.tableId, row.rowId);
        } catch (rollbackError) {
          rollbackFailures.push(rollbackError.message || "cleanup failed");
        }
      }
      let message = error.message || "Please try again.";
      if (error.status === 409) {
        message = "This email already has a VANAMORA farmer registration. Please contact VANAMORA support instead of submitting a second registration.";
      }
      if (rollbackFailures.length) {
        message += " Some temporary records could not be rolled back; please contact VANAMORA support before trying again.";
      }
      if (error.status === 401) {
        if (authStage === "account-create") message = "Appwrite rejected account creation (401). Check project sign-up settings.";
        else if (authStage === "email-session") message = "Email/password sign-in was rejected (401). Check whether this email already has an account and verify the password.";
        else if (authStage === "session-check") message = "Sign-in returned, but the browser could not confirm the session. This may be a cross-site cookie issue.";
        else message = "The account session expired while saving the farmer profile.";
      }
      if (error.status === 403) message = "Appwrite rejected access while saving or creating the account. Check project authentication and table permissions."
      if (error.status === 409) message = "An account or registration with this email already exists. If this is your account, check your password and contact the Vanamora team for registration support.";
      const diagnostic = error.status ? " [" + authStage + "; HTTP " + error.status + (error.type ? "; " + error.type : "") + "]" : " [" + authStage + "]";
      showStatus(`Registration was not completed: ${message}${diagnostic}`, true);
    } finally {
      submit.disabled = false;
      submit.textContent = originalText;
    }
  });
}
