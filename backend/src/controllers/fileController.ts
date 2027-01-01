import { type Request, type Response } from "express";
import path from "path";
import { ZipArchive } from "archiver";
import { prisma } from "../config/prisma.js";
import { FileType } from "../generated/prisma/enums.js";
import * as templateService from "../services/templateService.js";
import { validateStackSelection, mergeStackSelection, type StackSelection } from "../config/stack.js";
import { generateStackProject, type GeneratedFile } from "../services/stackGenerator.js";
import { requireOwnedProject } from "../services/ownership.js";

// We are moving to a fully DB-driven system as requested.
// Removed SANDBOX_ROOT and getProjectPath.


// --- Stack generation helpers -------------------------------------------------
// Generated files live in DB File records like everything else. The project's
// stack selection is stored in its citrusaas.json file.

async function writeGeneratedFiles(projectId: string, files: GeneratedFile[]) {
    for (const file of files) {
        await prisma.file.upsert({
            where: { id: `${projectId}-${file.path}` },
            create: {
                id: `${projectId}-${file.path}`,
                name: path.basename(file.path),
                path: file.path,
                type: FileType.FILE,
                content: file.content,
                projectId,
            },
            update: { content: file.content },
        });
    }
}

async function readStackSelection(projectId: string): Promise<StackSelection | null> {
    const record = await prisma.file.findFirst({
        where: { projectId, path: "citrusaas.json" },
    });
    if (!record?.content) return null;
    try {
        const parsed = JSON.parse(record.content);
        const result = validateStackSelection(parsed.selection);
        return result.ok ? result.selection : null;
    } catch {
        return null;
    }
}

export const getStack = async (req: Request, res: Response) => {
    try {
        const { projectId } = req.query;
        if (!projectId) return res.status(400).json({ error: "ProjectId is required" });
        if (!(await requireOwnedProject(req, res, projectId))) return;
        const selection = await readStackSelection(projectId as string);
        res.json({ selection });
    } catch (err: any) {
        console.error(err);
        res.status(500).json({ error: err.message });
    }
};

/**
 * Add modules to an existing stack project. Auth/database can only be set
 * when the project has none yet, language is locked, extras accumulate.
 * Generated files are refreshed; the user's other files are preserved.
 */
export const addStackModules = async (req: Request, res: Response) => {
    try {
        const { projectId, stack } = req.body;
        if (!projectId) return res.status(400).json({ error: "ProjectId is required" });
        const project = await requireOwnedProject(req, res, projectId);
        if (!project) return;

        const current = await readStackSelection(projectId);
        let selection: StackSelection;
        if (current) {
            const merged = mergeStackSelection(current, stack ?? {});
            if (!merged.ok) return res.status(400).json({ error: merged.error });
            selection = merged.selection;
        } else {
            const validated = validateStackSelection(stack);
            if (!validated.ok) return res.status(400).json({ error: validated.error });
            selection = validated.selection;
        }

        const files = generateStackProject(selection, project.name || "citrusaas-project");
        const keepPaths = new Set(files.map((f) => f.path));
        // Remove stale generated files (e.g. old module files) but keep user files.
        const existing = await prisma.file.findMany({ where: { projectId } });
        const stale = existing.filter(
            (f: any) =>
                (f.path.startsWith("src/modules/") || f.path === "src/app.js" || f.path === "src/app.ts" ||
                 f.path === "src/server.js" || f.path === "src/server.ts") &&
                !keepPaths.has(f.path)
        );
        if (stale.length) {
            await prisma.file.deleteMany({ where: { id: { in: stale.map((f: any) => f.id) } } });
        }
        await writeGeneratedFiles(projectId, files);
        res.json({ message: "Modules added and project regenerated", selection, files: files.map((f) => f.path) });
    } catch (err: any) {
        console.error(err);
        res.status(500).json({ error: err.message });
    }
};

export const createFile = async (req: Request, res: Response) => {
    try {
        const { filePath, projectId } = req.body;
        if (!filePath || !projectId) {
            return res.status(400).json({ error: "FilePath and ProjectId are required" });
        }
        if (!(await requireOwnedProject(req, res, projectId))) return;

        const existing = await prisma.file.findFirst({
            where: { projectId, path: filePath }
        });

        if (existing) {
            return res.status(400).json({ error: "File already exists" });
        }

        const newFile = await prisma.file.create({
            data: {
                id: `${projectId}-${filePath}`,
                name: path.basename(filePath),
                path: filePath,
                type: FileType.FILE,
                projectId: projectId,
                content: ""
            }
        });

        res.json({ message: "File created successfully", path: filePath });
    } catch (err: any) {
        console.error(err);
        res.status(500).json({ error: err.message });
    }
};

export const createFolder = async (req: Request, res: Response) => {
    try {
        const { folderPath, projectId } = req.body;
        if (!folderPath || !projectId) {
            return res.status(400).json({ error: "FolderPath and ProjectId are required" });
        }
        if (!(await requireOwnedProject(req, res, projectId))) return;

        const existing = await prisma.file.findFirst({
            where: { projectId, path: folderPath }
        });

        if (existing) {
            return res.status(400).json({ error: "Folder already exists" });
        }

        await prisma.file.create({
            data: {
                id: `${projectId}-${folderPath}`,
                name: path.basename(folderPath),
                path: folderPath,
                type: FileType.FOLDER,
                projectId: projectId,
            }
        });

        res.json({ message: "Folder created successfully", path: folderPath });
    } catch (err: any) {
        console.error(err);
        res.status(500).json({ error: err.message });
    }
};

export const deleteItem = async (req: Request, res: Response) => {
    try {
        const { itemPath, projectId } = req.body;
        if (!itemPath || !projectId) {
            return res.status(400).json({ error: "itemPath and ProjectId are required" });
        }
        if (!(await requireOwnedProject(req, res, projectId))) return;

        // Delete the item and its children (if it's a folder)
        await prisma.file.deleteMany({
            where: {
                OR: [
                    { path: itemPath, projectId },
                    { path: { startsWith: `${itemPath}/` }, projectId }
                ]
            }
        });

        res.json({ message: "Item deleted successfully" });
    } catch (err: any) {
        console.error(err);
        res.status(500).json({ error: err.message });
    }
};

export const saveFile = async (req: Request, res: Response) => {
    try {
        const { filePath, content, projectId } = req.body;
        if (!filePath || !projectId) {
            return res.status(400).json({ error: "FilePath and ProjectId are required" });
        }
        if (!(await requireOwnedProject(req, res, projectId))) return;

        await prisma.file.updateMany({
            where: {
                path: filePath,
                projectId: projectId,
            },
            data: {
                content: content || "",
            }
        });

        res.json({ message: "File saved successfully" });
    } catch (err: any) {
        console.error(err);
        res.status(500).json({ error: err.message });
    }
};

export const loadProject = async (req: Request, res: Response) => {
    try {
        const { projectId } = req.body;
        if (!projectId) {
            return res.status(400).json({ error: "ProjectId is required" });
        }

        if (!(await requireOwnedProject(req, res, projectId))) return;

        res.json({ message: "Project loading confirmed (DB driven)" });
    } catch (err: any) {
        console.error(err);
        res.status(500).json({ error: err.message });
    }
};

export const getFile = async (req: Request, res: Response) => {
    try {
        const { filePath, projectId } = req.query;
        if (!filePath || !projectId) {
            return res.status(400).json({ error: "FilePath and ProjectId are required" });
        }
        if (!(await requireOwnedProject(req, res, projectId))) return;

        const file = await prisma.file.findFirst({
            where: { projectId: projectId as string, path: filePath as string }
        });

        if (!file) {
            return res.status(404).json({ error: "File not found" });
        }

        res.json({ content: file.content });
    } catch (err: any) {
        console.error(err);
        res.status(500).json({ error: err.message });
    }
};

export const listFiles = async (req: Request, res: Response) => {
    try {
        const { dirPath, projectId } = req.query;
        if (!projectId) {
            return res.status(400).json({ error: "ProjectId is required" });
        }
        if (!(await requireOwnedProject(req, res, projectId))) return;

        const parentPath = typeof dirPath === 'string' && dirPath !== '.' ? dirPath : '';
        
        // Find all files and folders in this directory
        const allItems = await prisma.file.findMany({
            where: { projectId: projectId as string }
        });

        // Simulating filesystem listing from flat DB table
        const normalizedDirPath = parentPath ? (parentPath.endsWith('/') ? parentPath : parentPath + '/') : '';
        
        const files: any[] = [];
        const seenNames = new Set<string>();

        allItems.forEach(item => {
            if (item.path.startsWith(normalizedDirPath) && item.path !== parentPath) {
                const subPath = item.path.slice(normalizedDirPath.length);
                const pathParts = subPath.split('/');
                const name = pathParts[0]!;
                
                if (!seenNames.has(name)) {
                    seenNames.add(name);
                    // It's a directory if:
                    // 1. It has more than 1 part (e.g. "src/file.ts" -> "src" is a dir)
                    // 2. The item itself is a folder entry in the DB and matches this exact path
                    const isDirectory = pathParts.length > 1 || item.type === FileType.FOLDER;
                    files.push({
                        name,
                        type: isDirectory ? 'directory' : 'file',
                        path: normalizedDirPath + name
                    });
                }
            }
        });

        // Sort: directories first, then files
        files.sort((a, b) => {
            if (a.type === b.type) return a.name.localeCompare(b.name);
            return a.type === 'directory' ? -1 : 1;
        });

        res.json({ files });
    } catch (err: any) {
        console.error(err);
        res.status(500).json({ error: err.message });
    }
};

export const createTemplateFile = async (req: Request, res: Response) => {
    try {
        const { moduleId, fileType, projectId } = req.body;
        if (!moduleId || !fileType || !projectId) {
            return res.status(400).json({ error: "moduleId, fileType and projectId are required" });
        }
        const ownedProject = await requireOwnedProject(req, res, projectId);
        if (!ownedProject) return;

        // Legacy single-module endpoint now goes through the stack model so
        // exclusivity rules cannot be bypassed: the module is merged into the
        // project's selection and the project is regenerated, fully linked.
        const categoryOf: Record<string, "auth" | "database" | "extras"> = {
            jwt: "auth", oauth: "auth", sessions: "auth",
            mongodb: "database", postgre: "database", postgresql: "database",
            websocket: "extras", stripe: "extras", zod: "extras",
        };
        const category = categoryOf[moduleId];
        if (category) {
            const project = ownedProject;
            const language = fileType === "ts" ? "typescript" : "javascript";
            const patch: any = category === "extras" ? { extras: [moduleId] } : { [category]: moduleId };
            const current = await readStackSelection(projectId);
            let selection: StackSelection;
            if (current) {
                if (current.language !== language) {
                    return res.status(400).json({
                        error: `Project language is ${current.language}; modules are generated in that language only.`,
                    });
                }
                const merged = mergeStackSelection(current, patch);
                if (!merged.ok) return res.status(400).json({ error: merged.error });
                selection = merged.selection;
            } else {
                const validated = validateStackSelection({
                    language, auth: "none", database: "none", extras: [], ...patch,
                });
                if (!validated.ok) return res.status(400).json({ error: validated.error });
                selection = validated.selection;
            }
            const files = generateStackProject(selection, project.name || "citrusaas-project");
            await writeGeneratedFiles(projectId, files);
            return res.json({ message: "Module added and project regenerated", selection });
        }

        // Map frontend IDs to specific storage filenames
        const fileMap: Record<string, { ts: string, js: string }> = {
            'jwt': { ts: 'JwtAuth_TS.ts', js: 'JwtAuth_JS.js' },
            'zod': { ts: 'ZodSetup_TS.ts', js: 'ZodSetup_JS.js' },
            'websocket': { ts: 'WebSocket_TS.ts', js: 'WebSocket_JS.js' },
            'oauth': { ts: 'oauth.ts', js: 'oauth.js' },
            'stripe': { ts: 'stripe.ts', js: 'stripe.js' },
            'mongodb': { ts: 'MongoDB.ts', js: 'MongoDB.js' },
            'postgre': { ts: 'PostgreSQL.ts', js: 'PostgreSQL.js' },
            'sessions': { ts: 'sessions&cookie.ts', js: 'sessions&cookie.js' },
            'mysql': { ts: 'MySQLSetup_TS.ts', js: 'MySQLSetup_JS.js' },
            'prisma': { ts: 'PrismaSetup_TS.ts', js: 'PrismaSetup_JS.js' }
        };

        let sourceName: string;
        if (fileMap[moduleId]) {
            sourceName = fileType === 'ts' ? fileMap[moduleId].ts : fileMap[moduleId].js;
        } else {
            const baseName = moduleId.charAt(0).toUpperCase() + moduleId.slice(1) + 'Setup';
            sourceName = fileType === 'ts' ? `${baseName}_TS.ts` : `${baseName}_JS.js`;
        }

        const targetPath = `backend/src/${sourceName}`;

        // Fetch from Supabase Storage templates/base/...
        let templateContent: string;
        try {
            templateContent = await templateService.getBaseTemplateContent(sourceName);
        } catch (err: any) {
            return res.status(404).json({ error: `Template file '${sourceName}' for module '${moduleId}' not found in storage templates/base/ folder.` });
        }
        
        await prisma.file.upsert({
            where: { id: `${projectId}-${targetPath}` },
            create: {
                id: `${projectId}-${targetPath}`,
                name: sourceName,
                path: targetPath,
                type: FileType.FILE,
                content: templateContent,
                projectId: projectId,
            },
            update: { content: templateContent }
        });
        
        res.json({ message: "Template created successfully", path: `backend/src/${sourceName}` });
    } catch (err: any) {
        console.error(err);
        res.status(500).json({ error: err.message });
    }
};

export const initWorkspace = async (req: Request, res: Response) => {
    try {
        const { projectId, stack } = req.body;
        if (!projectId) return res.status(400).json({ error: "ProjectId is required" });
        const ownedProject = await requireOwnedProject(req, res, projectId);
        if (!ownedProject) return;

        // Stack projects: validate the selection and generate a linked,
        // ready-to-run project instead of dropping standalone template files.
        if (stack) {
            const validated = validateStackSelection(stack);
            if (!validated.ok) return res.status(400).json({ error: validated.error });
            const files = generateStackProject(validated.selection, ownedProject.name || "citrusaas-project");
            await prisma.file.deleteMany({ where: { projectId } });
            await writeGeneratedFiles(projectId, files);
            return res.json({
                message: "Stack project generated",
                selection: validated.selection,
                files: files.map((f) => f.path),
            });
        }

        const templateFiles = await templateService.getTemplateFilesWithContent("initial");

        await prisma.file.deleteMany({ where: { projectId } });

        for (const fileItem of templateFiles) {
            await prisma.file.create({
                data: {
                    id: `${projectId}-${fileItem.relativePath}`,
                    name: path.basename(fileItem.relativePath),
                    path: fileItem.relativePath,
                    type: FileType.FILE,
                    content: fileItem.content,
                    projectId: projectId
                }
            });
        }

        res.json({ message: "Workspace initialized successfully (DB only)" });
    } catch (err: any) {
        console.error(err);
        res.status(500).json({ error: err.message });
    }
};

export const downloadProjectZip = async (req: Request, res: Response) => {
    try {
        const { projectId } = req.query;
        if (!projectId) {
            return res.status(400).json({ error: "ProjectId is required" });
        }

        const project = await requireOwnedProject(req, res, projectId);
        if (!project) return;

        const files = await prisma.file.findMany({
            where: { projectId: projectId as string, type: FileType.FILE }
        });

        res.setHeader('Content-Type', 'application/zip');
        res.setHeader('Content-Disposition', `attachment; filename="${project.name || 'project'}.zip"`);

        const archive = new ZipArchive({
            zlib: { level: 9 }
        });

        archive.on('error', function(err) {
            console.error(err);
            if (!res.headersSent) {
                res.status(500).json({ error: err.message });
            }
        });

        archive.pipe(res);

        for (const file of files) {
            // Dependencies and secrets never ship in the ZIP: node_modules is
            // recreated by `npm install`, .env stays on the user's machine.
            if (file.path.split('/').includes('node_modules')) continue;
            if (file.path === '.env' || file.path.endsWith('/.env')) continue;
            archive.append(file.content || '', { name: file.path });
        }

        await archive.finalize();
    } catch (err: any) {
        console.error(err);
        if (!res.headersSent) {
            res.status(500).json({ error: err.message });
        }
    }
};
