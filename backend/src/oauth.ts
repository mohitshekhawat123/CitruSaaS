import express from "express";
import axios from "axios";
import bcrypt from "bcrypt";
import jwt from "jsonwebtoken";
import crypto from "node:crypto";
import { prisma } from "./config/prisma.js";

const router = express.Router();

function frontendUrl(): string {
  return (process.env.FRONTEND_URL || "http://localhost:5173").replace(/\/$/, "");
}

function failRedirect(res: express.Response, message: string) {
  const url = `${frontendUrl()}/auth/callback?error=${encodeURIComponent(message)}`;
  return res.redirect(url);
}

/**
 * GitHub OAuth login.
 * GET /auth/login    -> GitHub consent (scope read:user user:email, CSRF state)
 * GET /auth/callback -> find-or-create user, issue the same JWT as email
 *                       login, redirect to frontend /auth/callback with the
 *                       token in the URL fragment (#token=...) so it is not
 *                       sent to servers or written to access logs. The
 *                       frontend stores it exactly like email login.
 * GitHub OAuth App settings: callback URL must equal REDIRECT_URI
 * (http://localhost:5000/auth/callback locally).
 */
router.get("/login", (req, res) => {
  if (!process.env.CLIENT_ID || !process.env.REDIRECT_URI) {
    return failRedirect(res, "GitHub login is not configured on the server");
  }
  const state = crypto.randomBytes(24).toString("hex");
  res.cookie("github_oauth_state", state, {
    httpOnly: true,
    sameSite: "lax",
    maxAge: 10 * 60 * 1000,
    secure: process.env.NODE_ENV === "production",
  });
  const authUrl =
    "https://github.com/login/oauth/authorize?" +
    new URLSearchParams({
      client_id: process.env.CLIENT_ID,
      redirect_uri: process.env.REDIRECT_URI,
      scope: "read:user user:email",
      state,
    });
  return res.redirect(authUrl);
});

router.get("/callback", async (req, res) => {
  try {
    const code = req.query.code;
    if (!code || typeof code !== "string") {
      return failRedirect(res, "GitHub login failed: missing code");
    }
    // CSRF state check (cookie set by /auth/login).
    const cookieHeader = req.headers.cookie || "";
    const stateCookie = cookieHeader
      .split(";")
      .map((c) => c.trim())
      .find((c) => c.startsWith("github_oauth_state="))
      ?.slice("github_oauth_state=".length);
    res.clearCookie("github_oauth_state");
    if (!stateCookie || req.query.state !== stateCookie) {
      return failRedirect(res, "GitHub login failed: state mismatch, please retry");
    }
    if (!process.env.CLIENT_ID || !process.env.CLIENT_SECRET || !process.env.jwt_secret) {
      return failRedirect(res, "GitHub login is not configured on the server");
    }

    const tokenResponse = await axios.post(
      "https://github.com/login/oauth/access_token",
      {
        client_id: process.env.CLIENT_ID,
        client_secret: process.env.CLIENT_SECRET,
        code,
        redirect_uri: process.env.REDIRECT_URI,
      },
      { headers: { Accept: "application/json" }, timeout: 10000 }
    );
    const accessToken = tokenResponse.data?.access_token;
    if (!accessToken) {
      return failRedirect(res, "GitHub login failed: could not exchange code");
    }
    const ghHeaders = {
      Authorization: `Bearer ${accessToken}`,
      Accept: "application/vnd.github+json",
    };
    const profile = (await axios.get("https://api.github.com/user", {
      headers: ghHeaders,
      timeout: 10000,
    })).data;

    let email: string | null = profile.email ?? null;
    if (!email) {
      const emails = (await axios.get("https://api.github.com/user/emails", {
        headers: ghHeaders,
        timeout: 10000,
      })).data as Array<{ email: string; primary: boolean; verified: boolean }>;
      email =
        emails.find((e) => e.primary && e.verified)?.email ??
        emails.find((e) => e.verified)?.email ??
        null;
    }
    if (!email) {
      return failRedirect(res, "GitHub account has no verified email; sign up with email instead");
    }

    let user = await prisma.user.findUnique({ where: { email } });
    if (!user) {
      // Unique username from GitHub login, suffixed if taken.
      const base = String(profile.login || email.split("@")[0]).slice(0, 40);
      let username = base;
      for (let i = 2; await prisma.user.findUnique({ where: { username } }); i++) {
        username = `${base}-${i}`;
      }
      user = await prisma.user.create({
        data: {
          username,
          email,
          // Unusable random password: this account signs in via GitHub.
          password: await bcrypt.hash(crypto.randomBytes(32).toString("hex"), 10),
        },
      });
    }

    const token = jwt.sign(
      { userId: user.id, username: user.username, email: user.email },
      process.env.jwt_secret,
      { expiresIn: "30d" }
    );
    const fragment = new URLSearchParams({
      token,
      userId: user.id,
      username: user.username,
      isPremium: String(user.isPremium),
    });
    return res.redirect(`${frontendUrl()}/auth/callback#${fragment.toString()}`);
  } catch (err) {
    console.error("[GitHub OAuth] callback failed", err instanceof Error ? err.message : err);
    return failRedirect(res, "GitHub login failed, please try again");
  }
});

export default router;
