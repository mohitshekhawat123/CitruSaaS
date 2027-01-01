import type { Request, Response } from 'express';
import { prisma } from '../config/prisma.js';
import type { AuthedRequest } from '../services/userMiddlerware.js';
import { requireOwnedProject } from '../services/ownership.js';

export const createProject = async (req: Request, res: Response) => {
    try {
        const { name, description, framework, privacy } = req.body;
        if (!name) {
            return res.status(400).json({ error: "Name is required" });
        }
        // Owner always comes from the JWT, never from the request body.
        const userId = (req as AuthedRequest).user.userId;
        const newProject = await prisma.project.create({
            data: {
                name,
                description: description || '',
                framework: framework || '',
                privacy: privacy || 'public',
                userId,
            }
        });
        res.json(newProject);
    } catch (err: any) {
        console.error(err);
        res.status(500).json({ error: err.message });
    }
};

export const getProject = async (req: Request, res: Response) => {
    try {
        const project = await requireOwnedProject(req, res, req.params.id);
        if (!project) return;
        res.json(project);
    } catch (err: any) {
        console.error(err);
        res.status(500).json({ error: err.message });
    }
};

export const listProjects = async (req: Request, res: Response) => {
    try {
        // Only the authenticated user's own projects; ?userId= is ignored.
        const userId = (req as AuthedRequest).user.userId;
        const projects = await prisma.project.findMany({
            where: { userId },
            orderBy: { createdAt: 'desc' }
        });
        res.json(projects);
    } catch (err: any) {
        console.error(err);
        res.status(500).json({ error: err.message });
    }
};

export const deleteProject = async (req: Request, res: Response) => {
    try {
        const project = await requireOwnedProject(req, res, req.params.id);
        if (!project) return;
        await prisma.file.deleteMany({ where: { projectId: project.id } });
        await prisma.project.delete({ where: { id: project.id } });
        res.json({ message: "Project deleted successfully" });
    } catch (err: any) {
        console.error(err);
        res.status(500).json({ error: err.message });
    }
};
