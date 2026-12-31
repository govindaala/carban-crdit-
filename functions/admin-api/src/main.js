const { Client, Account, TablesDB, Storage, Query, Permission, Role, ID } = require("node-appwrite");

const DATABASE_ID = "vanamora";
const ADMIN_EMAIL = (process.env.VANAMORA_ADMIN_EMAIL || "").trim().toLowerCase();

module.exports = async ({ req, res, log, error }) => {
  try {
    let body = {};
    try { body = req.body && String(req.body).trim() ? JSON.parse(req.body) : {}; } catch { body = {}; }
    const action = req.query?.action || body.action || "";
    const requestId = req.query?.requestId || body.requestId || "";
    const farmerId = req.query?.farmerId || body.farmerId || "";
    const jwt = req.headers["x-appwrite-user-jwt"] || req.headers["X-Appwrite-User-JWT"];
    const endpoint = process.env.APPWRITE_FUNCTION_API_ENDPOINT;
    const projectId = process.env.APPWRITE_FUNCTION_PROJECT_ID;
    const apiKey = req.headers["x-appwrite-key"];

    if (!endpoint || !projectId || !apiKey) {
      throw new Error("Appwrite Function runtime credentials are unavailable. Check function scopes and runtime environment.");
    }

    const serviceClient = new Client().setEndpoint(endpoint).setProject(projectId).setKey(apiKey);
    const tables = new TablesDB(serviceClient);\n    const storage = new Storage(serviceClient);

    if (action === "public-summary") {
      const result = await tables.listRows({ databaseId: DATABASE_ID, tableId: "public_impact", queries: [Query.limit(1)] });
      return res.json({ ok: true, data: result.rows?.[0] || null });
    }

    // Public company enquiry intake is validated here; the browser never writes directly to the private table.
    if (action === "submit-company-request") {
      if (req.method !== "POST") return res.json({ ok: false, message: "POST required." }, 405);
      const clean = (value, max) => String(value ?? "").trim().slice(0, max);
      if (clean(body.website, 300)) return res.json({ ok: true, message: "Your requirement has been received." }, 200);
      const companyName = clean(body.companyName, 160);
      const contactName = clean(body.contactName, 120);
      const email = clean(body.email, 180).toLowerCase();
      const phone = clean(body.phone, 24);
      const state = clean(body.state, 100);
      const district = clean(body.district, 100);
      const farmerTarget = Number(body.farmerTarget);
      const treeTarget = Number(body.treeTarget);
      const speciesPreference = clean(body.speciesPreference, 500);
      const programmeNotes = clean(body.programmeNotes, 3000);
      if (!companyName || !contactName || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        return res.json({ ok: false, message: "Enter a company name, contact person and valid email address." }, 400);
      }
      if (!Number.isSafeInteger(farmerTarget) || farmerTarget < 1 || farmerTarget > 100000 ||
          !Number.isSafeInteger(treeTarget) || treeTarget < 1 || treeTarget > 10000000) {
        return res.json({ ok: false, message: "Enter valid farmer and tree targets." }, 400);
      }
      const created = await tables.createRow({
        databaseId: DATABASE_ID,
        tableId: "company_requests",
        rowId: ID.unique(),
        data: {
          companyName, contactName, email, phone, state, district,
          farmerTarget, treeTarget, speciesPreference, programmeNotes,
          status: "new", matchedFarmerCount: 0, matchedTreeCount: 0,
          matchedFarmerIds: "[]", matchSummary: "[]", createdAt: new Date().toISOString()
        }
      });
      log("A company partnership requirement was received.");
      return res.json({ ok: true, data: { requestId: created.$id } }, 201);
    }

    // Public contact enquiry intake. The browser never writes directly to the private table.
    if (action === "submit-enquiry") {
      if (req.method !== "POST") return res.json({ ok: false, message: "POST required." }, 405);
      const clean = (value, max) => String(value ?? "").trim().slice(0, max);
      if (clean(body.website, 300)) return res.json({ ok: true, message: "Thank you. Your enquiry has been received." }, 200);
      const name = clean(body.name, 120);
      const email = clean(body.email, 254).toLowerCase();
      const category = clean(body.category, 64) || "Other";
      const subject = clean(body.subject, 180);
      const message = clean(body.message, 3000);
      if (!name || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || message.length < 8) {
        return res.json({ ok: false, message: "Enter your name, a valid email and a message of at least 8 characters." }, 400);
      }
      const created = await tables.createRow({
        databaseId: DATABASE_ID, tableId: "enquiries", rowId: ID.unique(),
        data: { name, email, category, subject, message, status: "new", createdAt: new Date().toISOString() }
      });
      log("A public contact enquiry was received.");
      return res.json({ ok: true, message: "Thank you. Your enquiry has been received.", data: { enquiryId: created.$id } }, 201);
    }

    if (!jwt) return res.json({ ok: false, message: "Sign in required." }, 401);

    const userClient = new Client().setEndpoint(endpoint).setProject(projectId).setJWT(jwt);
    const account = new Account(userClient);
    const user = await account.get();
    if (!ADMIN_EMAIL || (user.email || "").toLowerCase() !== ADMIN_EMAIL) {
      return res.json({ ok: false, message: "Administrator access denied." }, 403);
    }

    if (action === "evidence-delete") {\n      if (req.method !== "POST") return res.json({ ok: false, message: "POST required." }, 405);\n      const fileId = String(body.fileId || "");\n      if (!fileId) return res.json({ ok: false, message: "File reference is required." }, 400);\n      const file = await storage.getFile({ bucketId: "vanamora_private", fileId });\n      if (!/^farmer-[a-zA-Z0-9_-]+-(land|bank)-/.test(file.name || "")) return res.json({ ok: false, message: "Invalid evidence file." }, 404);\n      await storage.deleteFile({ bucketId: "vanamora_private", fileId });\n      log("Farmer verification evidence deleted by approved administrator.");\n      return res.json({ ok: true });\n    }\n\n    if (action === "evidence-token") {\n      if (req.method !== "POST") return res.json({ ok: false, message: "POST required." }, 405);\n      const fileId = String(body.fileId || "");\n      if (!fileId) return res.json({ ok: false, message: "File reference is required." }, 400);\n      const file = await storage.getFile({ bucketId: "vanamora_private", fileId });\n      if (!/^farmer-[a-zA-Z0-9_-]+-(land|bank)-/.test(file.name || "")) return res.json({ ok: false, message: "Invalid evidence file." }, 404);\n      const token = await storage.createFileToken({ bucketId: "vanamora_private", fileId, expire: "5 minutes" });\n      return res.json({ ok: true, data: { token: token.token } });\n    }\n\n    if (action === "review-farmer") {
      if (req.method !== "POST") return res.json({ ok: false, message: "POST required." }, 405);
      if (!farmerId) return res.json({ ok: false, message: "Farmer record ID is required." }, 400);
      const nextStatus = String(body.status || "").toLowerCase();
      if (!["pending", "approved", "rejected"].includes(nextStatus)) {
        return res.json({ ok: false, message: "Status must be pending, approved or rejected." }, 400);
      }
      const updated = await tables.updateRow({
        databaseId: DATABASE_ID,
        tableId: "farmer_profiles",
        rowId: farmerId,
        data: { reviewStatus: nextStatus }
      });
      log("Farmer review status updated by approved administrator.");
      return res.json({ ok: true, data: { id: updated.$id, reviewStatus: updated.reviewStatus } });
    }

    // Read every page instead of silently truncating admin data at 500 rows.
    // A hard ceiling prevents an unexpectedly large table from exhausting function time.
    const read = async (tableId) => {
      const rows = [];
      let cursor = null;
      for (let page = 0; page < 20; page++) {
        const queries = [Query.limit(500), Query.orderDesc("$createdAt")];
        if (cursor) queries.push(Query.cursorAfter(cursor));
        const result = await tables.listRows({ databaseId: DATABASE_ID, tableId, queries });
        const batch = result.rows || [];
        rows.push(...batch);
        if (batch.length < 500) break;
        cursor = batch[batch.length - 1].$id;
      }
      return rows;
    };

    const [farmers, parcels, trees, consents, companyRequests, enquiries, companies, projects, projectFarmers, payments, monitoring, agreements, documents, emailLogs, auditLogs, carbonProjects, carbonMeasurements, evidenceFiles] = await Promise.all([
      read("farmer_profiles"), read("land_parcels"), read("tree_groups"), read("consent_records"), read("company_requests"),
      read("enquiries"), read("companies"), read("projects"), read("project_farmers"), read("payments"),
      read("tree_monitoring"), read("agreements"), read("documents"), read("email_logs"), read("audit_logs"),
      read("carbon_projects"), read("carbon_measurements")
    ]);

    const makeSummary = () => {
      const species = {};
      for (const tree of trees) {
        const name = String(tree.species || "Other");
        species[name] = (species[name] || 0) + Number(tree.treeCount || 0);
      }
      const states = new Set(farmers.map((item) => item.state).filter(Boolean));
      const districts = new Set(farmers.map((item) => item.district).filter(Boolean));
      return {
        totalFarmers: farmers.length,
        approvedFarmers: farmers.filter((item) => item.reviewStatus === "approved").length,
        totalTrees: trees.reduce((sum, item) => sum + Number(item.treeCount || 0), 0),
        varieties: Object.keys(species).length,
        totalLandHectares: parcels.reduce((sum, item) => sum + Number(item.areaHectares || 0), 0),
        treeAreaHectares: trees.some((item) => item.treeAreaHectares !== null && item.treeAreaHectares !== undefined)
          ? trees.reduce((sum, item) => sum + Number(item.treeAreaHectares || 0), 0)
          : null,
        totalParcels: parcels.length,
        states: states.size,
        districts: districts.size,
        speciesJson: JSON.stringify(Object.entries(species).sort((a, b) => b[1] - a[1]).map(([name, count]) => ({ name, count }))),
        updatedAt: new Date().toISOString()
      };
    };

    const summary = makeSummary();
    const existing = await tables.listRows({ databaseId: DATABASE_ID, tableId: "public_impact", queries: [Query.limit(1)] });
    if (existing.rows?.length) {
      await tables.updateRow({ databaseId: DATABASE_ID, tableId: "public_impact", rowId: existing.rows[0].$id, data: summary });
    } else {
      await tables.createRow({
        databaseId: DATABASE_ID,
        tableId: "public_impact",
        rowId: "current",
        data: summary,
        permissions: [Permission.read(Role.any()), Permission.update(Role.user(user.$id))]
      });
    }

    if (action === "match-company-request") {
      if (req.method !== "POST") return res.json({ ok: false, message: "POST required." }, 405);
      if (!requestId) return res.json({ ok: false, message: "Company request ID is required." }, 400);
      const request = await tables.getRow({ databaseId: DATABASE_ID, tableId: "company_requests", rowId: requestId });
      const parcelById = new Map(parcels.map((parcel) => [parcel.$id, parcel]));
      const treeByOwner = {};
      for (const tree of trees) {
        const parcel = parcelById.get(tree.parcelId);
        if (!parcel) continue;
        (treeByOwner[tree.ownerUserId] ||= []).push({
          species: String(tree.species || "Other"),
          count: Number(tree.treeCount || 0),
          origin: tree.treeOrigin || "not-recorded",
          category: tree.treeCategory || "not-recorded"
        });
      }

      const alreadyAllocated = new Set();
      for (const companyRequest of companyRequests) {
        if (companyRequest.$id !== request.$id && companyRequest.status === "matched") {
          try { JSON.parse(companyRequest.matchedFarmerIds || "[]").forEach((id) => alreadyAllocated.add(id)); } catch {}
        }
      }

      // Only approved farmers with active, explicit buyer-aggregation consent may be matched.
      // The newest consent record wins; withdrawn or absent consent excludes the farmer.
      const latestConsentByUser = new Map();
      for (const consent of consents) {
        if (!latestConsentByUser.has(consent.ownerUserId)) latestConsentByUser.set(consent.ownerUserId, consent);
      }
      let candidates = farmers
        .filter((farmer) => {
          const consent = latestConsentByUser.get(farmer.userId);
          return farmer.reviewStatus === "approved" && consent?.buyerAggregation === true && !consent.withdrawnAt;
        })
        .map((farmer) => {
          const groups = treeByOwner[farmer.userId] || [];
          return { ...farmer, groups, treeCount: groups.reduce((sum, group) => sum + group.count, 0) };
        })
        .filter((farmer) => farmer.treeCount > 0 && !alreadyAllocated.has(farmer.userId));

      if (request.state) candidates = candidates.filter((farmer) => (farmer.state || "").toLowerCase() === request.state.toLowerCase());
      if (request.district) candidates = candidates.filter((farmer) => (farmer.district || "").toLowerCase() === request.district.toLowerCase());
      const preferences = String(request.speciesPreference || "").split(/[,;]+/).map((item) => item.trim().toLowerCase()).filter(Boolean);
      if (preferences.length) candidates = candidates.filter((farmer) => farmer.groups.some((group) => preferences.some((term) => group.species.toLowerCase().includes(term))));

      const farmerTarget = Math.max(1, Math.min(100000, Number(request.farmerTarget) || 1));
      const treeTarget = Math.max(1, Number(request.treeTarget) || 1);
      let chosen = [];
      let bestTreeCount = -1;
      const trials = Math.min(100, Math.max(20, candidates.length * 2));
      for (let trial = 0; trial < trials; trial++) {
        const shuffled = [...candidates];
        for (let index = shuffled.length - 1; index > 0; index--) {
          const swap = Math.floor(Math.random() * (index + 1));
          [shuffled[index], shuffled[swap]] = [shuffled[swap], shuffled[index]];
        }
        const sample = shuffled.slice(0, farmerTarget);
        const count = sample.reduce((sum, farmer) => sum + farmer.treeCount, 0);
        if (count > bestTreeCount) { chosen = sample; bestTreeCount = count; }
        if (count >= treeTarget) { chosen = sample; bestTreeCount = count; break; }
      }

      const matchedFarmers = chosen.map((farmer) => ({
        userId: farmer.userId,
        name: farmer.fullName,
        village: farmer.village,
        district: farmer.district,
        state: farmer.state,
        reviewStatus: farmer.reviewStatus,
        treeCount: farmer.treeCount,
        species: farmer.groups.map((group) => ({ name: group.species, count: group.count, origin: group.origin, category: group.category }))
      }));
      const treeCount = matchedFarmers.reduce((sum, farmer) => sum + farmer.treeCount, 0);
      const matchStatus = matchedFarmers.length === farmerTarget && treeCount >= treeTarget ? "matched" : matchedFarmers.length ? "shortfall" : "no-eligible-farmers";
      await tables.updateRow({
        databaseId: DATABASE_ID,
        tableId: "company_requests",
        rowId: request.$id,
        data: {
          status: matchStatus,
          matchedFarmerCount: matchedFarmers.length,
          matchedTreeCount: treeCount,
          matchedFarmerIds: JSON.stringify(matchedFarmers.map((farmer) => farmer.userId)),
          matchSummary: JSON.stringify(matchedFarmers)
        }
      });
      return res.json({
        ok: true,
        data: { farmerCount: matchedFarmers.length, treeCount, farmerTarget, treeTarget, farmers: matchedFarmers }
      });
    }

    return res.json({
      ok: true,
      data: {
        farmers: farmers.map(({ $id, $createdAt, $updatedAt, ...record }) => ({ ...record, id: $id, createdAt: record.createdAt || $createdAt })),
        parcels: parcels.map(({ $id, ...record }) => ({ ...record, id: $id })),
        trees: trees.map(({ $id, ...record }) => ({ ...record, id: $id })),
        companyRequests: companyRequests.map(({ $id, ...record }) => ({ ...record, id: $id })),
        enquiries: enquiries.map(({ $id, ...record }) => ({ ...record, id: $id })),
        consents: consents.map(({ $id, ...record }) => ({ ...record, id: $id })),
        companies: companies.map(({ $id, ...record }) => ({ ...record, id: $id })),
        projects: projects.map(({ $id, ...record }) => ({ ...record, id: $id })),
        projectFarmers: projectFarmers.map(({ $id, ...record }) => ({ ...record, id: $id })),
        payments: payments.map(({ $id, ...record }) => ({ ...record, id: $id })),
        monitoring: monitoring.map(({ $id, ...record }) => ({ ...record, id: $id })),
        agreements: agreements.map(({ $id, ...record }) => ({ ...record, id: $id })),
        documents: documents.map(({ $id, ...record }) => ({ ...record, id: $id })),
        emailLogs: emailLogs.map(({ $id, ...record }) => ({ ...record, id: $id })),
        auditLogs: auditLogs.map(({ $id, ...record }) => ({ ...record, id: $id })),
        carbonProjects: carbonProjects.map(({ $id, ...record }) => ({ ...record, id: $id })),
        carbonMeasurements: carbonMeasurements.map(({ $id, ...record }) => ({ ...record, id: $id })),\n        evidenceFiles,
        publicSummary: summary
      }
    });
  } catch (exception) {
    error(exception?.stack || exception?.message || String(exception));
    return res.json({ ok: false, message: "हमारी सेवाएँ अस्थायी रूप से उपलब्ध नहीं हैं। हमारी तकनीकी टीम समस्या ठीक कर रही है। कृपया कुछ समय बाद दोबारा प्रयास करें।" }, 500);
  }
};
