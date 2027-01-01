import { Router } from 'express';
import usermiddleware from "../services/userMiddlerware.js";
import { createProject, getProject, listProjects, deleteProject } from '../controllers/projectController.js';

const router = Router();

// All routes here require a valid JWT; ownership is checked per project
// in the controllers (see services/ownership.ts).
router.use("/projects", usermiddleware);

router.post('/projects', createProject);
router.get('/projects', listProjects);
router.get('/projects/:id', getProject);
router.delete('/projects/:id', deleteProject);

export default router;
