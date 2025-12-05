require("dotenv").config();
const express = require("express");
const cors = require("cors");
const { MongoClient, ServerApiVersion, ObjectId } = require("mongodb");

const app = express();
const port = process.env.PORT || 5000;

app.use(cors());
app.use(express.json());

// --------------------------------------
// 🔥 CONNECT MongoDB (only once)
// --------------------------------------
const uri = `mongodb+srv://${process.env.DB_USER}:${process.env.DB_PASS}@cluster0.4kannoz.mongodb.net/?retryWrites=true&w=majority`;

const client = new MongoClient(uri, {
  serverApi: { version: ServerApiVersion.v1, strict: true, deprecationErrors: true }
});

let users, biodatas, favourites, requests;

async function connectDB() {
  try {
    await client.connect();
    const db = client.db("MatrimonyDB");

    users = db.collection("users");
    biodatas = db.collection("biodatas");
    favourites = db.collection("favourites");
    requests = db.collection("requests");

    console.log("🔥 MongoDB Connected");
  } catch (err) {
    console.error(err);
  }
}
connectDB();

// --------------------------------------
// 🔐 USER REGISTER
// --------------------------------------
app.post("/register", async (req, res) => {
  const user = req.body;

  const exist = await users.findOne({ email: user.email });
  if (exist) return res.status(400).send("User already exists");

  user.role = "user";

  const result = await users.insertOne(user);
  res.send(result);
});

// --------------------------------------
// 🔐 USER LOGIN
// --------------------------------------
app.post("/login", async (req, res) => {
  const { email, password } = req.body;

  const user = await users.findOne({ email, password });
  if (!user) return res.status(400).send("Invalid credentials");

  res.send(user);
});

// --------------------------------------
// 👤 GET USER BY ID
// --------------------------------------
app.get("/user/:id", async (req, res) => {
  const result = await users.findOne({ _id: new ObjectId(req.params.id) });
  res.send(result);
});

// --------------------------------------
// 🧬 CREATE BIODATA
// --------------------------------------
app.post("/biodata", async (req, res) => {
  const result = await biodatas.insertOne(req.body);
  res.send(result);
});

// --------------------------------------
// 🧬 GET All BIODATAS
// --------------------------------------
app.get("/biodata", async (req, res) => {
  const result = await biodatas.find().toArray();
  res.send(result);
});

// --------------------------------------
// 🧬 GET SINGLE BIODATA
// --------------------------------------
app.get("/biodata/:id", async (req, res) => {
  const result = await biodatas.findOne({ _id: new ObjectId(req.params.id) });
  res.send(result);
});

// --------------------------------------
// 🧬 UPDATE BIODATA
// --------------------------------------
app.put("/biodata/:id", async (req, res) => {
  const result = await biodatas.updateOne(
    { _id: new ObjectId(req.params.id) },
    { $set: req.body }
  );
  res.send(result);
});

// --------------------------------------
// 🧬 DELETE BIODATA
// --------------------------------------
app.delete("/biodata/:id", async (req, res) => {
  const result = await biodatas.deleteOne({ _id: new ObjectId(req.params.id) });
  res.send(result);
});

// --------------------------------------
// ⭐ ADD Favourite
// --------------------------------------
app.post("/favourite", async (req, res) => {
  const result = await favourites.insertOne(req.body);
  res.send(result);
});

// --------------------------------------
// ⭐ GET Favourites By User
// --------------------------------------
app.get("/favourite/:email", async (req, res) => {
  const result = await favourites.find({ userEmail: req.params.email }).toArray();
  res.send(result);
});

// --------------------------------------
// 📩 SEND CONTACT REQUEST
// --------------------------------------
app.post("/request", async (req, res) => {
  const result = await requests.insertOne(req.body);
  res.send(result);
});

// --------------------------------------
// 📩 GET MY RECEIVED REQUESTS
// --------------------------------------
app.get("/request/receiver/:email", async (req, res) => {
  const result = await requests.find({ receiverEmail: req.params.email }).toArray();
  res.send(result);
});

// --------------------------------------
// 📩 GET MY SENT REQUESTS
// --------------------------------------
app.get("/request/sender/:email", async (req, res) => {
  const result = await requests.find({ senderEmail: req.params.email }).toArray();
  res.send(result);
});

// --------------------------------------
// 👑 ADMIN: GET ALL USERS
// --------------------------------------
app.get("/admin/users", async (req, res) => {
  const result = await users.find().toArray();
  res.send(result);
});

// --------------------------------------
// 👑 ADMIN: MAKE ADMIN
// --------------------------------------
app.patch("/admin/make-admin/:id", async (req, res) => {
  const result = await users.updateOne(
    { _id: new ObjectId(req.params.id) },
    { $set: { role: "admin" } }
  );
  res.send(result);
});

// --------------------------------------
// 👑 ADMIN: DELETE USER
// --------------------------------------
app.delete("/admin/user/:id", async (req, res) => {
  const result = await users.deleteOne({ _id: new ObjectId(req.params.id) });
  res.send(result);
});

// --------------------------------------
app.get("/", (req, res) => {
  res.send("🔥 Matrimony server running...");
});

app.listen(port, () => {
  console.log(`🚀 Server running on port ${port}`);
});
