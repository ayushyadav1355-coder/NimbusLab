import "dotenv/config";
import app from "./app.js";
import { connectDB } from "./config/db.js";
import { ensureSeeded } from "./services/seed.js";

const PORT = Number(process.env.PORT) || 5000;

async function startLocalServer() {
  try {
    await connectDB();
    await ensureSeeded();
    console.log("MongoDB connected and initial NimbusLab state verified.");
  } catch (err) {
    console.warn("Warning: Could not connect to MongoDB at startup:", err.message);
    console.warn("Set MONGODB_URI in your .env file before using data routes.");
  }

  app.listen(PORT, () => {
    console.log(`NimbusLab API running locally at http://localhost:${PORT}`);
    console.log(`Health check: http://localhost:${PORT}/health`);
  });
}

startLocalServer();
