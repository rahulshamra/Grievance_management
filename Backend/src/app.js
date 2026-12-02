import express from "express";
import cors from "cors";
import router from "./routes/index.js";
import { notFound, errorHandler } from "./middlewares/error.js";

const app = express();
app.use(cors());
app.use(express.json({ limit: "2mb" }));
app.get("/health", (_req, res) => res.json({ success: true, message: "Grievance API is running" }));
app.use("/api", router);
app.use(notFound);
app.use(errorHandler);
export default app;
