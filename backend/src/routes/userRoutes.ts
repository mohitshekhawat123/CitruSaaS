import { Router } from "express";
import usermiddleware from "../services/userMiddlerware.js";
import { userSignupPost, userLoginPost, downgradePremium, getMe } from "../controllers/userController.js";

const router = Router();

// Public auth
router.post("/signup", userSignupPost);
router.post("/login", userLoginPost);

// Authenticated
router.get("/me", usermiddleware, getMe);
router.get("/auth/verify", usermiddleware, getMe);
// No PUT /premium: premium is granted only by the verified Dodo webhook.
router.put("/premium/cancel", usermiddleware, downgradePremium);

export default router;
