import jwt from "jsonwebtoken";
import type { NextFunction, Request, Response } from "express";

export interface AuthUser {
  userId: string;
  username?: string;
  email?: string;
}

export type AuthedRequest = Request & { user: AuthUser };

/**
 * JWT auth middleware. Every non-public API route goes through this.
 * Token payload: { userId, username, email }, signed with the lowercase
 * `jwt_secret` env var (exact name, shared with the terminal service).
 */
const usermiddleware = (req: Request, res: Response, next: NextFunction) => {
  const secret = process.env.jwt_secret;
  if (!secret) {
    console.error("[auth] jwt_secret env var is not set");
    return res.status(500).json({ error: "Server auth is not configured" });
  }
  const authHeader = req.headers.authorization;
  const token =
    authHeader && authHeader.startsWith("Bearer ")
      ? authHeader.slice("Bearer ".length).trim()
      : null;
  if (!token) {
    return res.status(401).json({ error: "Unauthorized: No token provided" });
  }
  try {
    const decoded = jwt.verify(token, secret) as AuthUser;
    if (!decoded || typeof decoded.userId !== "string" || !decoded.userId) {
      return res.status(401).json({ error: "Unauthorized: Invalid token" });
    }
    (req as AuthedRequest).user = decoded;
    return next();
  } catch {
    return res.status(401).json({ error: "Unauthorized: Invalid token" });
  }
};

export default usermiddleware;
