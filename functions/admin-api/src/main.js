const { Client, Account, TablesDB, Query } = require("node-appwrite");

module.exports = async ({ req, res, log, error }) => {
  try {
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

    const serverClient = new Client()
      .setEndpoint(process.env.APPWRITE_FUNCTION_API_ENDPOINT)
      .setProject(process.env.APPWRITE_FUNCTION_PROJECT_ID)
      .setKey(process.env.APPWRITE_FUNCTION_API_KEY);
    const tables = new TablesDB(serverClient);
    const databaseId = "vanamora";
    const read = async (tableId) => {
      const result = await tables.listRows({
        databaseId,
        tableId,
        queries: [Query.limit(500), Query.orderDesc("$createdAt")]
      });
      return result.rows || [];
    };

    const [farmers, parcels, trees] = await Promise.all([
      read("farmer_profiles"),
      read("land_parcels"),
      read("tree_groups")
    ]);
    return res.json({
      ok:true,
      data:{
        farmers: farmers.map(({$id,$createdAt,$updatedAt,...r})=>({...r,id:$id,createdAt:r.createdAt||$createdAt})),
        parcels: parcels.map(({$id,$createdAt,$updatedAt,...r})=>({...r,id:$id})),
        trees: trees.map(({$id,$createdAt,$updatedAt,...r})=>({...r,id:$id}))
      }
    });
  } catch (e) {
    error(e?.stack || e?.message || String(e));
    return res.json({ ok:false, message:"Admin data could not be loaded. Check function deployment and table permissions." }, 500);
  }
};