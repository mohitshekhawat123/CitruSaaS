import { Router } from "express";
import usermiddleware from "../services/userMiddlerware.js";
import { generateBoilerplate } from "../controllers/generate_controller.js";

const router = Router();

// All routes here require a valid JWT; ownership is checked per project
// in the controllers (see services/ownership.ts).
router.use("/generate", usermiddleware);

router.post("/generate", generateBoilerplate);

export default router;
