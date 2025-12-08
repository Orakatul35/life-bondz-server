// server.js
require("dotenv").config();
const express = require("express");
const cors = require("cors");
const jwt = require("jsonwebtoken");
const { MongoClient, ObjectId, ServerApiVersion } = require("mongodb");

const app = express();
const port = process.env.PORT || 5000;

app.use(cors());
app.use(express.json());

const uri = `mongodb+srv://${process.env.DB_USER}:${process.env.DB_PASS}@cluster0.l3osxvh.mongodb.net/?retryWrites=true&w=majority`;
const client = new MongoClient(uri, {
  serverApi: { version: ServerApiVersion.v1, strict: true, deprecationErrors: true },
});

// JWT Middleware
function verifyJWT(req, res, next) {
  const authHeader = req.headers.authorization;
  if (!authHeader) return res.status(401).send({ message: "Unauthorized" });
  const token = authHeader.split(" ")[1];
  jwt.verify(token, process.env.JWT_SECRET, (err, decoded) => {
    if (err) return res.status(403).send({ message: "Forbidden" });
    req.decoded = decoded;
    next();
  });
}

async function run() {
  try {
    await client.connect();
    console.log("MongoDB Connected");

    const db = client.db("matrimonyDB");
    const userCol = db.collection("users");
    const biodataCol = db.collection("biodatas");
    const counterCol = db.collection("counters");
    const successCol = db.collection("successStories");
    const contactCol = db.collection("contactRequests");
    const favCol = db.collection("favourites");

    // ---------------- JWT ----------------
    app.post("/jwt", (req, res) => {
      const { email } = req.body;
      if (!email) return res.status(400).send({ message: "Email required" });
      const token = jwt.sign({ email }, process.env.JWT_SECRET, { expiresIn: "5h" });
      res.send({ token });
    });

    // ---------------- Users ----------------
    app.post("/users", async (req, res) => {
      const { email, name, role, premium } = req.body;
      if (!email || !name) return res.status(400).send({ message: "Email & Name required" });
      const userData = { email, name, role: role || "user", premium: premium || false, updatedAt: new Date() };
      const result = await userCol.updateOne({ email }, { $set: userData }, { upsert: true });
      res.send(result);
    });

    app.get("/users/:email", async (req, res) => {
      const email = req.params.email;
      const user = await userCol.findOne({ email });
      res.send({ role: user?.role || "user", premium: user?.premium || false });
    });

    // ---------------- Biodata ----------------
    async function getNextBiodataId() {
      const result = await counterCol.findOneAndUpdate(
        { _id: "biodataId" },
        { $inc: { seq: 1 } },
        { upsert: true, returnDocument: "after" }
      );
      return result.value.seq;
    }

    app.post("/biodatas", verifyJWT, async (req, res) => {
      const biodata = req.body;
      biodata.biodataId = await getNextBiodataId();
      biodata.ownerEmail = req.decoded.email;
      biodata.createdAt = new Date();
      const result = await biodataCol.insertOne(biodata);
      res.send(result);
    });

    app.get("/biodatas", async (req, res) => {
      const { page = 1, limit = 20, sort = "asc", gender, minAge, maxAge, permanentDivision } = req.query;
      const query = {};
      if (gender) query.biodataType = gender;
      if (minAge || maxAge) query.age = {};
      if (minAge) query.age.$gte = Number(minAge);
      if (maxAge) query.age.$lte = Number(maxAge);
      if (permanentDivision) query.permanentDivision = permanentDivision;

      const skip = (Number(page) - 1) * Number(limit);
      const sortOrder = sort === "asc" ? 1 : -1;

      const total = await biodataCol.countDocuments(query);
      const biodatas = await biodataCol.find(query).sort({ age: sortOrder }).skip(skip).limit(Number(limit)).toArray();
      res.send({ biodatas, total });
    });

    app.get("/biodatas/:id", verifyJWT, async (req, res) => {
      const id = req.params.id;
      if (!ObjectId.isValid(id)) return res.status(400).send({ error: "Invalid ID" });
      const biodata = await biodataCol.findOne({ _id: new ObjectId(id) });
      res.send(biodata);
    });

    // ---------------- Favourites ----------------
    app.post("/favourites", verifyJWT, async (req, res) => {
      const { biodataId } = req.body;
      const userEmail = req.decoded.email;
      const exists = await favCol.findOne({ biodataId, userEmail });
      if (exists) return res.status(400).send({ message: "Already added" });
      const result = await favCol.insertOne({ biodataId, userEmail, createdAt: new Date() });
      res.send(result);
    });

    app.get("/favourites", verifyJWT, async (req, res) => {
      const userEmail = req.decoded.email;
      const favs = await favCol.find({ userEmail }).toArray();
      res.send(favs);
    });

    // ---------------- Contact Requests ----------------
    app.post("/contact-requests", verifyJWT, async (req, res) => {
      const request = { ...req.body, userEmail: req.decoded.email, status: "Pending", createdAt: new Date() };
      const result = await contactCol.insertOne(request);
      res.send(result);
    });

    app.get("/contact-requests", verifyJWT, async (req, res) => {
      const userEmail = req.decoded.email;
      const requests = await contactCol.find({ userEmail }).toArray();
      res.send(requests);
    });

    // ---------------- Success Stories ----------------
    app.post("/success-stories", verifyJWT, async (req, res) => {
      const story = { ...req.body, createdAt: new Date() };
      const result = await successCol.insertOne(story);
      res.send(result);
    });

    app.get("/success-stories", async (req, res) => {
      const stories = await successCol.find().sort({ createdAt: -1 }).toArray();
      res.send(stories);
    });

    // ---------------- Root ----------------
    app.get("/", (req, res) => res.send("LifeBondz Matrimony Server Running"));

    app.listen(port, () => console.log(`Server running at ${port}`));
  } catch (err) {
    console.error(err);
  }
}

run().catch(console.dir);
