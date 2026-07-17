import express from 'express';
import cors from 'cors';
import multer from 'multer';
import dotenv from 'dotenv';
import path from 'path';

// Load environment variables immediately before other internal modules are imported
dotenv.config();

import { authenticateToken, requireAdmin } from './middleware/auth';
import {
  register,
  login,
  listPendingUsers,
  approveUser,
  rejectUser
} from './controllers/auth.controller';
import {
  uploadEpisode,
  listEpisodes,
  getEpisodeDetail,
  deleteEpisode,
  updateProgress,
  getProgress,
  getContinueWatching,
  streamEpisode,
  streamEpisodeFile
} from './controllers/episode.controller';

const app = express();
const PORT = process.env.PORT || 5500;

// Enable CORS
app.use(cors({
  origin: '*', // For development, allow all. In production, lock down to frontend URL.
  credentials: true
}));

app.use(express.json());

// Set up multer for file uploads in the backend root's temporary folder
const uploadPath = path.join(__dirname, '../temp');
const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, uploadPath);
  },
  filename: (req, file, cb) => {
    cb(null, `${Date.now()}_${file.originalname}`);
  }
});
const upload = multer({ storage });

// Public routes
app.get('/health', (req, res) => {
  res.json({ status: 'ok', timestamp: new Date() });
});
app.post('/api/auth/register', register);
app.post('/api/auth/login', login);

// Admin-only user management routes
app.get('/api/admin/pending-users', authenticateToken, requireAdmin, listPendingUsers);
app.post('/api/admin/approve/:userId', authenticateToken, requireAdmin, approveUser);
app.delete('/api/admin/reject/:userId', authenticateToken, requireAdmin, rejectUser);

// Episode management routes
app.post('/api/episodes', authenticateToken, requireAdmin, upload.single('video'), uploadEpisode);
app.get('/api/episodes', authenticateToken, listEpisodes);
app.get('/api/episodes/continue-watching', authenticateToken, getContinueWatching);
app.get('/api/episodes/:id/stream', streamEpisode); // public streaming route for video player compatibility
app.get('/api/episodes/:id/stream/:filename', streamEpisodeFile); // dynamic public HLS streaming route
app.get('/api/episodes/:id', authenticateToken, getEpisodeDetail);
app.delete('/api/episodes/:id', authenticateToken, requireAdmin, deleteEpisode);

// Watch progress tracking routes
app.post('/api/progress', authenticateToken, updateProgress);
app.get('/api/progress/:episodeId', authenticateToken, getProgress);

// Start server
app.listen(PORT, () => {
  console.log(`OnePlace backend server running on port ${PORT}`);
});
