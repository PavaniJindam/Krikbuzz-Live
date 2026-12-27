import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import express from 'express';
import cors from 'cors';
import pool from './db/pool.js';
import authRoutes from './routes/auth.routes.js';
import matchesRoutes from './routes/matches.routes.js';
import { attachWebSocketServer } from './ws/wsHub.js';
import {
  createReplayManager,
  maybeAutoStartDemo,
} from './services/replay.service.js';
import { createCommentaryService } from './services/ai.service.js';
import {
  createChatRateLimiter,
  createChatModerationService,
} from './services/chat.service.js';
import { createAskService } from './services/ask.service.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Always load server/.env regardless of the current working directory
dotenv.config({ path: path.resolve(__dirname, '../.env') });

const app = express();
const PORT = Number(process.env.PORT) || 5000;
const CLIENT_ORIGIN = process.env.CLIENT_ORIGIN || 'http://localhost:5173';

app.use(
  cors({
    origin: CLIENT_ORIGIN,
    credentials: true,
  })
);
app.use(express.json());

app.get('/api/health', (_req, res) => {
  res.status(200).json({ status: 'ok' });
});

app.use('/api/auth', authRoutes);
app.use('/api/matches', matchesRoutes);

const server = http.createServer(app);
const wsHub = attachWebSocketServer(server);
const commentaryService = createCommentaryService({
  broadcastCommentaryFn: wsHub.broadcastCommentary,
});
const replayManager = createReplayManager({
  broadcastBallFn: wsHub.broadcastBall,
  // Demo replay uses pre-saved commentary from server/data/demoCommentary.json
  // and must never trigger Gemini LLM calls.
});
const chatRateLimiter = createChatRateLimiter();
const chatModerationService = createChatModerationService();
const askService = createAskService();

app.locals.broadcastBall = wsHub.broadcastBall;
app.locals.broadcastChat = wsHub.broadcastChat;
app.locals.scheduleBallCommentary = commentaryService.scheduleBallCommentary;
app.locals.chatRateLimiter = chatRateLimiter;
app.locals.chatModerationService = chatModerationService;
app.locals.askService = askService;
app.locals.replayManager = replayManager;

server.listen(PORT, () => {
  console.log(`Krikbuzz Live server listening on http://localhost:${PORT}`);
  console.log(`Krikbuzz Live WebSocket ready at ws://localhost:${PORT}/ws?matchId=<id>&since=<seq>`);
  maybeAutoStartDemo({ replayManager, dbPool: pool });
});
