require("dotenv").config();
const express = require("express");
const cors = require("cors");
const mongoose = require("mongoose");

const app = express();
app.use(cors());
app.use(express.json());

// --- CONNESSIONE A MONGODB ---
const mongoUri = process.env.MONGODB_URI;
if (!mongoUri) {
  console.error("⚠️ MONGODB_URI non impostata nelle variabili d'ambiente");
  process.exit(1);
}

mongoose
  .connect(mongoUri, { useNewUrlParser: true, useUnifiedTopology: true })
  .then(() => console.log("✅ Connesso a MongoDB"))
  .catch((err) => {
    console.error("Errore connessione MongoDB:", err);
    process.exit(1);
  });

// --- MODELLO DELLA CHIAVE ---
const licenseSchema = new mongoose.Schema({
  key: { type: String, unique: true, required: true },
  active: { type: Boolean, default: true },
  createdAt: { type: Date, default: Date.now },
  boundDevice: { type: String, default: null }, // ID del dispositivo
  firstActivatedAt: { type: Date, default: null },
  lastValidatedAt: { type: Date, default: null },
  validationsCount: { type: Number, default: 0 }
});

const License = mongoose.model("License", licenseSchema);

// --- FUNZIONE PER GENERARE CHIAVI ---
function generateKeyString() {
  const part = () =>
    Math.random().toString(36).toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 4);
  return `VT-${part()}-${part()}-${part()}`;
}

// --- ENDPOINT: GENERA CHIAVE ---
app.post("/api/generate-key", async (req, res) => {
  try {
    let key;
    let exists = true;

    // genera finché non trovi una chiave unica
    while (exists) {
      key = generateKeyString();
      const found = await License.findOne({ key });
      if (!found) exists = false;
    }

    const license = new License({ key });
    await license.save();

    return res.json({ key });
  } catch (err) {
    console.error("Errore in /api/generate-key:", err);
    return res.status(500).json({ error: "Errore server" });
  }
});

// --- ENDPOINT: ATTIVA CHIAVE PER UN DISPOSITIVO ---
app.post("/api/activate-key", async (req, res) => {
  const { key, deviceId } = req.body;

  if (!key || !deviceId) {
    return res.status(400).json({ success: false, message: "Dati mancanti" });
  }

  try {
    const license = await License.findOne({ key: key.trim() });

    if (!license || !license.active) {
      return res.json({
        success: false,
        reason: "invalid_or_inactive",
        message: "Chiave non valida o disattivata"
      });
    }

    // Se la chiave non è ancora legata a un dispositivo -> la leghiamo
    if (!license.boundDevice) {
      license.boundDevice = deviceId;
      license.firstActivatedAt = new Date();
      await license.save();

      return res.json({ success: true });
    }

    // Se è già legata a un altro dispositivo
    if (license.boundDevice !== deviceId) {
      return res.json({
        success: false,
        reason: "already_bound",
        message: "Questa chiave è già stata usata su un altro dispositivo"
      });
    }

    // È già legata a questo stesso device -> ok
    return res.json({ success: true });
  } catch (err) {
    console.error("Errore in /api/activate-key:", err);
    return res.status(500).json({ success: false, message: "Errore server" });
  }
});

// --- ENDPOINT: VALIDA CHIAVE SU USO NORMALE ---
app.post("/api/validate-key", async (req, res) => {
  const { key, deviceId } = req.body;

  if (!key || !deviceId) {
    return res.status(400).json({ valid: false, message: "Dati mancanti" });
  }

  try {
    const license = await License.findOne({ key: key.trim() });

    if (!license || !license.active) {
      return res.json({
        valid: false,
        reason: "invalid_or_inactive",
        message: "Chiave non valida o disattivata"
      });
    }

    if (!license.boundDevice || license.boundDevice !== deviceId) {
      return res.json({
        valid: false,
        reason: "not_bound_or_other_device",
        message: "Questa chiave non è attivata per questo dispositivo"
      });
    }

    license.lastValidatedAt = new Date();
    license.validationsCount = (license.validationsCount || 0) + 1;
    await license.save();

    return res.json({ valid: true });
  } catch (err) {
    console.error("Errore in /api/validate-key:", err);
    return res.status(500).json({ valid: false, message: "Errore server" });
  }
});

// --- AVVIO SERVER ---
const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`🚀 Server in ascolto sulla porta ${PORT}`);
});
