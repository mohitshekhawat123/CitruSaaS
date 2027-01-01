import type { Request, Response } from "express";
import { prisma } from "../config/prisma.js";
import type { AuthedRequest } from "./userMiddlerware.js";

/**
 * Load a project only if it belongs to the authenticated user.
 * Returns the project, or null after sending a 404. Non-owners (and
 * null-owner legacy projects) get the same 404 as a missing project,
 * so project existence is not leaked.
 */
export async function requireOwnedProject(
  req: Request,
  res: Response,
  projectId: unknown
) {
  if (!projectId || typeof projectId !== "string") {
    res.status(400).json({ error: "ProjectId is required" });
    return null;
  }
  const project = await prisma.project.findUnique({
    where: { id: projectId },
  });
  const userId = (req as AuthedRequest).user?.userId;
  if (!project || !project.userId || project.userId !== userId) {
    res.status(404).json({ error: "Project not found" });
    return null;
  }
  return project;
}
