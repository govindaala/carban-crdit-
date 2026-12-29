const { Client, Account, TablesDB, Query, ID } = require("node-appwrite");

module.exports = async ({ req, res, log, error }) => {
  try {
    const body = req.bodyJson || (() => { try { return JSON.parse(req.bodyRaw || "{}"); } catch { return {}; } })();
    const serverClient = new Client()
      .setEndpoint(process.env.APPWRITE_FUNCTION_API_ENDPOINT)
      .setProject(process.env.APPWRITE_FUNCTION_PROJECT_ID)
      .setKey(process.env.APPWRITE_FUNCTION_API_KEY);
    const tables = new TablesDB(serverClient);
    const databaseId = "vanamora";

    const ensureEnquiriesTable = async () => {
      try {
        await tables.createTable({
          databaseId,
          tableId: "enquiries",
          name: "Enquiries",
          permissions: [],
          rowSecurity: true,
          columns: [
            { key:"name", type:"varchar", size:120, required:true },
            { key:"email", type:"email", required:true },
            { key:"category", type:"varchar", size:48, required:true },
            { key:"subject", type:"varchar", size:180, required:false },
            { key:"message", type:"text", required:true },
            { key:"status", type:"varchar", size:24, required:true, default:"new" },
            { key:"createdAt", type:"datetime", required:true }
          ]
        });
      } catch (e) {
        if (e.code !== 409 && !String(e.message || "").toLowerCase().includes("already exists")) throw e;
      }
    };

    // Public contact-form submission. Keep this action narrowly scoped and validate all fields.
    if (body.action === "submit-enquiry") {
      if (body.website) return res.json({ ok:true, message:"Thank you. Your enquiry has been received." });
      const name = String(body.name || "").trim().slice(0,120);
      const email = String(body.email || "").trim().toLowerCase().slice(0,254);
      const category = String(body.category || "Other").trim().slice(0,48);
      const subject = String(body.subject || "").trim().slice(0,180);
      const message = String(body.message || "").trim().slice(0,3000);
      if (!name || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || message.length < 8) {
        return res.json({ ok:false, message:"Please enter a valid name, email and message." }, 400);
      }
      const allowed = ["Farmer","Buyer / investor","Implementation partner","Research / institution","Other"];
      if (!allowed.includes(category)) return res.json({ ok:false, message:"Invalid enquiry category." }, 400);
      await ensureEnquiriesTable();
      await tables.createRow({
        databaseId,
        tableId:"enquiries",
        rowId:ID.unique(),
        data:{ name,email,category,subject,message,status:"new",createdAt:new Date().toISOString() },
        permissions:[]
      });
      return res.json({ ok:true, message:"Thank you. Your enquiry has been received." });
    }

    // All data-reading actions require the approved administrator's live Appwrite JWT.
    const jwt = req.headers["x-appwrite-user-jwt"] || req.headers["X-Appwrite-User-JWT"];
    if (!jwt) return res.json({ ok:false, message:"Sign in required." }, 401);
    const userClient = new Client()
      .setEndpoint(process.env.APPWRITE_FUNCTION_API_ENDPOINT)
      .setProject(process.env.APPWRITE_FUNCTION_PROJECT_ID)
      .setJWT(jwt);
    const account = new Account(userClient);
    const user = await account.get();
    if ((user.email || "").toLowerCase() !== (process.env.VANAMORA_ADMIN_EMAIL || "").toLowerCase()) {
      return res.json({ ok:false, message:"Administrator access denied." }, 403);
    }

    await ensureEnquiriesTable();
    const read = async (tableId) => {
      const result = await tables.listRows({
        databaseId,
        tableId,
        queries: [Query.limit(500), Query.orderDesc("$createdAt")]
      });
      return result.rows || [];
    };
    const [farmers, parcels, trees, enquiries] = await Promise.all([
      read("farmer_profiles"),
      read("land_parcels"),
      read("tree_groups"),
      read("enquiries")
    ]);
    return res.json({
      ok:true,
      data:{
        farmers: farmers.map(({$id,$createdAt,$updatedAt,...r})=>({...r,id:$id,createdAt:r.createdAt||$createdAt})),
        parcels: parcels.map(({$id,$createdAt,$updatedAt,...r})=>({...r,id:$id})),
        trees: trees.map(({$id,$createdAt,$updatedAt,...r})=>({...r,id:$id})),
        enquiries: enquiries.map(({$id,$createdAt,$updatedAt,...r})=>({...r,id:$id,createdAt:r.createdAt||$createdAt}))
      }
    });
  } catch (e) {
    error(e?.stack || e?.message || String(e));
    return res.json({ ok:false, message:"The request could not be completed. Check the Appwrite function logs." }, 500);
  }
};