require("dotenv").config();
const express = require("express");
const cors = require("cors");
const jwt = require("jsonwebtoken");
const { MongoClient, ObjectId, ServerApiVersion } = require("mongodb");

const app = express();
const port = process.env.PORT || 5000;

app.use(cors());
app.use(express.json());

// Validate required env variables
if (!process.env.DB_USER || !process.env.DB_PASS || !process.env.JWT_SECRET) {
  console.error("Missing required environment variables (DB_USER, DB_PASS, JWT_SECRET).");
  process.exit(1);
}

// MongoDB Connection
const uri = `mongodb+srv://${process.env.DB_USER}:${process.env.DB_PASS}@cluster0.l3osxvh.mongodb.net/?retryWrites=true&w=majority`;
const client = new MongoClient(uri, {
  serverApi: { version: ServerApiVersion.v1, strict: true, deprecationErrors: true },
});

// ---------------- JWT Middleware ----------------
function verifyJWT(req, res, next) {
  const authHeader = req.headers.authorization || req.headers.Authorization;
  if (!authHeader) return res.status(401).send({ valid: false, message: "Unauthorized: No token" });

  const token = authHeader.startsWith("Bearer ") ? authHeader.split(" ")[1] : authHeader;

  jwt.verify(token, process.env.JWT_SECRET, (err, decoded) => {
    if (err) return res.status(403).send({ valid: false, message: "Forbidden: Invalid or expired token" });
    req.decoded = decoded;
    next();
  });
}

// ---------------- Admin Middleware ----------------
async function checkAdmin(req, res, next) {
  try {
    const user = await client.db("matrimonyDB").collection("users").findOne({ email: req.decoded.email });
    if (!user || user.role !== "admin") return res.status(403).send({ message: "Forbidden: Admin only" });
    next();
  } catch (err) {
    console.error("Admin check error:", err);
    res.status(500).send({ message: "Internal server error" });
  }
}

// ---------------- RUN SERVER ----------------
async function run() {
  try {
    await client.connect();
    console.log("MongoDB Connected");

    const db = client.db("matrimonyDB");
    const userCol = db.collection("users");
    const biodataCol = db.collection("biodatas");
    const contactRequestCol = db.collection("contactRequests");

    // ---------------- JWT ----------------
    app.post("/jwt", (req, res) => {
      const { email } = req.body;
      if (!email) return res.status(400).send({ message: "Email required" });
      const token = jwt.sign({ email }, process.env.JWT_SECRET, { expiresIn: "5h" });
      res.send({ token });
    });

    app.get("/jwt/verify", verifyJWT, async (req, res) => {
      try {
        const user = await userCol.findOne({ email: req.decoded.email });
        res.send({ valid: true, email: req.decoded.email, role: user?.role || "user" });
      } catch (err) {
        console.error("JWT verify error:", err);
        res.status(500).send({ valid: false, message: "Internal server error" });
      }
    });

    // ---------------- Users ----------------
    app.post("/users", async (req, res) => {
      const { email, name, role, premium } = req.body;
      if (!email || !name) return res.status(400).send({ message: "Email & Name required" });
      const userData = { email, name, role: role || "user", premium: !!premium, favorites: [], updatedAt: new Date() };
      const result = await userCol.updateOne({ email }, { $set: userData }, { upsert: true });
      res.send(result);
    });

    app.get("/users/:email", async (req, res) => {
      const email = req.params.email;
      const user = await userCol.findOne({ email });
      res.send({ role: user?.role || "user", premium: user?.premium || false, favorites: user?.favorites || [] });
    });

    app.get("/users", verifyJWT, checkAdmin, async (req, res) => {
      const { search } = req.query;
      const query = search ? { name: { $regex: search, $options: "i" } } : {};
      const users = await userCol.find(query).sort({ updatedAt: -1 }).toArray();
      res.send(users);
    });

    app.patch("/users/:email/premium", verifyJWT, checkAdmin, async (req, res) => {
      const email = req.params.email;
      const { premium } = req.body;
      if (premium === undefined) return res.status(400).send({ message: "premium field required" });
      const result = await userCol.updateOne({ email }, { $set: { premium: !!premium, updatedAt: new Date() } });
      if (result.matchedCount === 0) return res.status(404).send({ message: "User not found" });
      res.send({ success: true, message: `Premium status updated to ${premium}` });
    });

    // ---------------- Biodatas ----------------
    app.get("/biodatas", async (req, res) => {
      try {
        const { page = 1, limit = 10, premiumRequested } = req.query;
        const query = {};
        if (premiumRequested === "true") query.premiumRequested = true;

        const total = await biodataCol.countDocuments(query);
        const biodatas = await biodataCol.find(query)
          .skip((Number(page) - 1) * Number(limit))
          .limit(Number(limit))
          .toArray();

        res.send({ total, biodatas });
      } catch (err) {
        console.error("Get biodatas error:", err);
        res.status(500).send({ total: 0, biodatas: [] });
      }
    });

    // Approve/Reject Premium Request
    app.patch("/biodatas/:id/approve-premium", verifyJWT, checkAdmin, async (req, res) => {
      try {
        const id = req.params.id;
        const { approve } = req.body;

        if (!ObjectId.isValid(id)) return res.status(400).send({ message: "Invalid biodata ID" });

        const result = await biodataCol.updateOne(
          { _id: new ObjectId(id) },
          { $set: { isPremium: !!approve, premiumRequested: false, updatedAt: new Date() } }
        );

        if (result.matchedCount === 0) return res.status(404).send({ message: "Biodata not found" });

        res.send({ success: true, message: `Premium ${approve ? "approved" : "rejected"} successfully` });
      } catch (err) {
        console.error("Approve/reject premium error:", err);
        res.status(500).send({ message: "Internal server error" });
      }
    });

    // ---------------- Favorites ----------------
    app.patch("/users/:email/favorites", verifyJWT, async (req, res) => {
      try {
        const email = req.params.email;
        const { biodataId, action } = req.body; // action: "add" | "remove"

        if (!biodataId || !["add", "remove"].includes(action))
          return res.status(400).send({ message: "Invalid request" });

        const user = await userCol.findOne({ email });
        if (!user) return res.status(404).send({ message: "User not found" });

        let favorites = user.favorites || [];

        if (action === "add" && !favorites.includes(biodataId)) favorites.push(biodataId);
        if (action === "remove") favorites = favorites.filter(id => id !== biodataId);

        await userCol.updateOne({ email }, { $set: { favorites, updatedAt: new Date() } });
        res.send({ success: true, favorites });
      } catch (err) {
        console.error("Update favorites error:", err);
        res.status(500).send({ message: "Internal server error" });
      }
    });

    // ---------------- Contact Requests ----------------
    app.get("/contact-requests/my", verifyJWT, async (req, res) => {
      const requestingUser = req.decoded.email;
      const userDoc = await userCol.findOne({ email: requestingUser });
      const query = userDoc.role === "admin" ? {} : { userEmail: requestingUser };
      const requests = await contactRequestCol.find(query).sort({ createdAt: -1 }).toArray();
      res.send(requests);
    });

    app.post("/contact-requests", verifyJWT, async (req, res) => {
      const requestingUser = req.decoded.email;
      const { biodataId, name, mobile, email } = req.body;
      if (!biodataId || !name) return res.status(400).send({ message: "biodataId & name required" });

      const existing = await contactRequestCol.findOne({ biodataId, userEmail: requestingUser });
      if (existing) return res.status(400).send({ message: "Request already sent" });

      const newRequest = { biodataId, name, userEmail: requestingUser, mobile: mobile || "", email: email || "", status: "Pending", createdAt: new Date() };
      const result = await contactRequestCol.insertOne(newRequest);
      res.send({ success: true, requestId: result.insertedId, message: "Contact request sent successfully" });
    });

    app.delete("/contact-requests/:id", verifyJWT, async (req, res) => {
      const id = req.params.id;
      if (!ObjectId.isValid(id)) return res.status(400).send({ message: "Invalid request ID" });

      const request = await contactRequestCol.findOne({ _id: new ObjectId(id) });
      if (!request) return res.status(404).send({ message: "Request not found" });

      const requestingUser = req.decoded.email;
      const userDoc = await userCol.findOne({ email: requestingUser });
      if (request.userEmail !== requestingUser && userDoc.role !== "admin")
        return res.status(403).send({ message: "Forbidden: Cannot delete this request" });

      await contactRequestCol.deleteOne({ _id: new ObjectId(id) });
      res.send({ success: true, message: "Request deleted successfully" });
    });

    // ---------------- Root ----------------
    app.get("/", (req, res) => res.send("LifeBondz Matrimony Server Running"));

    app.listen(port, () => console.log(`Server running at ${port}`));
  } catch (err) {
    console.error("Server startup error:", err);
    process.exit(1);
  }
}

run().catch(console.dir);
