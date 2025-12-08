// server.js
require("dotenv").config();
const express = require("express");
const cors = require("cors");
const jwt = require("jsonwebtoken");
const { MongoClient, ObjectId } = require("mongodb");

const app = express();
const port = process.env.PORT || 5000;

// Middleware
app.use(cors());
app.use(express.json());

// MongoDB Connection
const uri = `mongodb+srv://${process.env.DB_USER}:${process.env.DB_PASS}@phlearner.tk4afnk.mongodb.net/`;
const client = new MongoClient(uri);

// JWT Middleware
function verifyJWT(req, res, next) {
  const token = req.headers.authorization?.split(" ")[1];
  if (!token) return res.status(401).send({ message: "Unauthorized" });

  jwt.verify(token, process.env.JWT_SECRET, (err, decoded) => {
    if (err) return res.status(403).send({ message: "Forbidden" });
    req.decoded = decoded;
    next();
  });
}

// Run Server
async function run() {
  try {
    await client.connect();
    console.log("✅ MongoDB Connected Successfully");

    const db = client.db("MatrimonyDB");

    // Collections
    const userCol = db.collection("users");
    const biodataCol = db.collection("biodatas");
    const counterCol = db.collection("counters");
    const successCol = db.collection("successStories");

    /* ====================================================
       🔐 AUTH ROUTES
    ==================================================== */

    // Generate JWT
    app.post("/jwt", (req, res) => {
      const token = jwt.sign(
        { email: req.body.email },
        process.env.JWT_SECRET,
        { expiresIn: "5h" }
      );
      res.send({ token });
    });

    // Register or Update User
    app.post("/users", async (req, res) => {
      const { email, name, role } = req.body;

      const userData = {
        email,
        name,
        role: role || "user",
        updatedAt: new Date(),
      };

      const result = await userCol.updateOne(
        { email },
        { $set: userData },
        { upsert: true }
      );

      res.send(result);
    });

    /* ====================================================
       📄 BIODATA ROUTES
    ==================================================== */

    // Auto Increment
    async function getNextId() {
      const result = await counterCol.findOneAndUpdate(
        { _id: "biodataId" },
        { $inc: { seq: 1 } },
        { upsert: true, returnDocument: "after" }
      );
      return result.value.seq;
    }

    // Add Biodata
    app.post("/biodatas", verifyJWT, async (req, res) => {
      const biodata = req.body;
      biodata.biodataId = await getNextId();
      biodata.ownerEmail = req.decoded.email;
      biodata.createdAt = new Date();

      const result = await biodataCol.insertOne(biodata);
      res.send(result);
    });

    // Get All Biodatas
    app.get("/biodatas", async (req, res) => {
      const data = await biodataCol.find().toArray();
      res.send(data);
    });

    // Get Single Biodata
    app.get("/biodatas/:id", async (req, res) => {
      const id = req.params.id;
      if (!ObjectId.isValid(id))
        return res.status(400).send({ error: "Invalid ID" });

      const item = await biodataCol.findOne({ _id: new ObjectId(id) });
      res.send(item);
    });

    /* ====================================================
       ❤️ SUCCESS STORIES
    ==================================================== */

    // Add Story
    app.post("/success-stories", verifyJWT, async (req, res) => {
      const story = { ...req.body, createdAt: new Date() };
      const result = await successCol.insertOne(story);
      res.send(result);
    });

    // Get All Stories
    app.get("/success-stories", async (req, res) => {
      const list = await successCol.find().toArray();
      res.send(list);
    });

    /* ====================================================
       HOME ROUTE
    ==================================================== */

    app.get("/", (req, res) => {
      res.send("💖 LifeBondz Matrimony Server Running Perfectly!");
    });

    // Start Server
    app.listen(port, () => {
      console.log(`🚀 Server Live at http://localhost:${port}`);
    });

  } catch (error) {
    console.error("❌ Server Error:", error);
  }
}

run().catch(console.dir);
