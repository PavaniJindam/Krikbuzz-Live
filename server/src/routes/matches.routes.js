import express from 'express';
import { authenticate, requireAdmin, requireFan } from '../middleware/auth.js';
import {
  parseMatchId,
  listMatches,
  getMatchById,
  getBallsSince,
  validateDeliveryInput,
  simulateDelivery,
} from '../services/cricket.service.js';
import {
  validatePredictionInput,
  createPrediction,
  getMatchLeaderboard,
} from '../services/prediction.service.js';
import {
  validateChatInput,
  parseChatLimit,
  createChatMessage,
  getRecentChatMessages,
  createChatRateLimiter,
  createChatModerationService,
} from '../services/chat.service.js';
import {
  validateAskInput,
  createAskService,
} from '../services/ask.service.js';

const defaultChatRateLimiter = createChatRateLimiter();
const defaultChatModerationService = createChatModerationService();
const defaultAskService = createAskService();

const router = express.Router();

function parseNonNegativeInt(value) {
  if (value === undefined || value === null || value === '') {
    return 0;
  }
  if (typeof value !== 'string' || !/^\d+$/.test(value)) {
    return null;
  }
  const num = Number(value);
  if (!Number.isSafeInteger(num) || num < 0) {
    return null;
  }
  return num;
}

router.get('/', async (_req, res) => {
  try {
    const matches = await listMatches();
    return res.status(200).json({ matches });
  } catch (err) {
    console.error('List matches error:', err.message);
    return res.status(500).json({ error: 'Failed to load matches.' });
  }
});

router.get('/:id', async (req, res) => {
  const matchId = parseMatchId(req.params.id);
  if (matchId === null) {
    return res.status(400).json({ error: "Match ID must be a positive integer or 'demo'." });
  }

  try {
    const match = await getMatchById(matchId);
    if (!match) {
      return res.status(404).json({ error: 'Match not found.' });
    }
    return res.status(200).json({ match });
  } catch (err) {
    console.error('Get match error:', err.message);
    return res.status(500).json({ error: 'Failed to load match details.' });
  }
});

router.get('/:id/balls', async (req, res) => {
  const matchId = parseMatchId(req.params.id);
  if (matchId === null) {
    return res.status(400).json({ error: "Match ID must be a positive integer or 'demo'." });
  }

  const sinceSeq = parseNonNegativeInt(req.query.since);
  if (sinceSeq === null) {
    return res.status(400).json({ error: 'since query parameter must be a non-negative integer.' });
  }

  try {
    const data = await getBallsSince(matchId, sinceSeq);
    if (!data) {
      return res.status(404).json({ error: 'Match not found.' });
    }
    return res.status(200).json({
      matchId: data.matchId,
      since: data.since,
      lastSeq: data.lastSeq,
      count: data.balls.length,
      balls: data.balls,
    });
  } catch (err) {
    console.error('Get balls error:', err.message);
    return res.status(500).json({ error: 'Failed to load ball events.' });
  }
});

router.post('/:id/simulate', authenticate, requireAdmin, async (req, res) => {
  const matchId = parseMatchId(req.params.id);
  if (matchId === null) {
    return res.status(400).json({ error: "Match ID must be a positive integer or 'demo'." });
  }

  const { delivery, error: validationError } = validateDeliveryInput(req.body);
  if (validationError) {
    return res.status(400).json({ error: validationError });
  }

  try {
    const result = await simulateDelivery(matchId, delivery);
    if (result.error) {
      return res.status(result.status).json({ error: result.error });
    }
    if (typeof req.app.locals.broadcastBall === 'function') {
      req.app.locals.broadcastBall(matchId, result.ball, result.match);
    }
    if (typeof req.app.locals.scheduleBallCommentary === 'function') {
      req.app.locals.scheduleBallCommentary(matchId, result.ball, {
        source: 'admin_simulate',
      });
    }
    return res.status(201).json({
      ball: result.ball,
      match: result.match,
    });
  } catch (err) {
    console.error('Simulate delivery error:', err.message);
    return res.status(500).json({ error: 'Failed to simulate delivery.' });
  }
});

router.get('/:id/replay', authenticate, requireAdmin, (req, res) => {
  const matchId = parseMatchId(req.params.id);
  if (matchId === null) {
    return res.status(400).json({ error: "Match ID must be a positive integer or 'demo'." });
  }

  const replayManager = req.app.locals.replayManager;
  if (!replayManager) {
    return res.status(500).json({ error: 'Replay manager is not configured.' });
  }

  const status = replayManager.getReplayStatus(matchId);
  if (!status) {
    return res.status(200).json({ replay: { matchId, status: 'idle' } });
  }
  return res.status(200).json({ replay: status });
});

router.post('/:id/replay', authenticate, requireAdmin, async (req, res) => {
  const matchId = parseMatchId(req.params.id);
  if (matchId === null) {
    return res.status(400).json({ error: "Match ID must be a positive integer or 'demo'." });
  }

  const replayManager = req.app.locals.replayManager;
  if (!replayManager) {
    return res.status(500).json({ error: 'Replay manager is not configured.' });
  }

  const action = typeof req.body?.action === 'string' ? req.body.action.trim().toLowerCase() : '';
  const intervalMs = req.body?.intervalMs;

  try {
    let result;
    if (action === 'start') {
      result = await replayManager.startReplay(matchId, intervalMs);
    } else if (action === 'pause') {
      result = replayManager.pauseReplay(matchId);
    } else if (action === 'resume') {
      result = replayManager.resumeReplay(matchId, intervalMs);
    } else {
      return res.status(400).json({
        error: "action is required and must be one of 'start', 'pause', or 'resume'.",
      });
    }

    if (result.error) {
      return res.status(result.status).json({ error: result.error });
    }
    return res.status(result.status).json({ replay: result.replay });
  } catch (err) {
    console.error('Replay control error:', err.message);
    return res.status(500).json({ error: 'Failed to control replay.' });
  }
});

router.post('/:id/predictions', authenticate, requireFan, async (req, res) => {
  const matchId = parseMatchId(req.params.id);
  if (matchId === null) {
    return res.status(400).json({ error: "Match ID must be a positive integer or 'demo'." });
  }

  const { prediction: validated, error: validationError } = validatePredictionInput(req.body);
  if (validationError) {
    return res.status(400).json({ error: validationError });
  }

  try {
    const result = await createPrediction(matchId, req.user.id, validated);
    if (result.error) {
      return res.status(result.status).json({ error: result.error });
    }
    return res.status(201).json({ prediction: result.prediction });
  } catch (err) {
    console.error('Create prediction error:', err.message);
    return res.status(500).json({ error: 'Failed to submit prediction.' });
  }
});

router.get('/:id/leaderboard', async (req, res) => {
  const matchId = parseMatchId(req.params.id);
  if (matchId === null) {
    return res.status(400).json({ error: "Match ID must be a positive integer or 'demo'." });
  }

  try {
    const data = await getMatchLeaderboard(matchId);
    if (!data) {
      return res.status(404).json({ error: 'Match not found.' });
    }
    return res.status(200).json(data);
  } catch (err) {
    console.error('Get leaderboard error:', err.message);
    return res.status(500).json({ error: 'Failed to load leaderboard.' });
  }
});

router.get('/:id/chat', async (req, res) => {
  const matchId = parseMatchId(req.params.id);
  if (matchId === null) {
    return res.status(400).json({ error: "Match ID must be a positive integer or 'demo'." });
  }

  const limit = parseChatLimit(req.query.limit);
  if (limit === null) {
    return res.status(400).json({ error: 'limit query parameter must be an integer between 1 and 200.' });
  }

  try {
    const messages = await getRecentChatMessages(matchId, limit);
    if (!messages) {
      return res.status(404).json({ error: 'Match not found.' });
    }
    return res.status(200).json({ matchId, count: messages.length, messages });
  } catch (err) {
    console.error('Get chat messages error:', err.message);
    return res.status(500).json({ error: 'Failed to load chat messages.' });
  }
});

router.post('/:id/chat', authenticate, requireFan, async (req, res) => {
  const matchId = parseMatchId(req.params.id);
  if (matchId === null) {
    return res.status(400).json({ error: "Match ID must be a positive integer or 'demo'." });
  }

  const { text, error: validationError } = validateChatInput(req.body);
  if (validationError) {
    return res.status(400).json({ error: validationError });
  }

  // Reserve rate-limit slot synchronously BEFORE any async moderation or DB call
  // so concurrent requests cannot bypass 5 messages / 10 seconds per user.
  const rateLimiter = req.app.locals.chatRateLimiter || defaultChatRateLimiter;
  const rateStatus = rateLimiter.consume(req.user.id);
  if (!rateStatus.allowed) {
    res.set('Retry-After', String(rateStatus.retryAfterSeconds));
    return res.status(429).json({
      error: 'Rate limit exceeded. Maximum 5 messages per 10 seconds.',
      retryAfterSeconds: rateStatus.retryAfterSeconds,
    });
  }

  const moderationService =
    req.app.locals.chatModerationService || defaultChatModerationService;
  const createChatFn = req.app.locals.createChatMessage || createChatMessage;

  try {
    const moderation = await moderationService.moderateMessage(text, { matchId });
    const result = await createChatFn(matchId, req.user.id, text, moderation);

    if (result.status === 404) {
      return res.status(404).json({ error: result.error });
    }

    if (result.status === 422) {
      return res.status(422).json({
        error: result.error,
        moderation: result.moderation,
      });
    }

    if (typeof req.app.locals.broadcastChat === 'function') {
      req.app.locals.broadcastChat(matchId, result.message);
    }

    return res.status(201).json({ message: result.message });
  } catch (err) {
    console.error('Create chat message error:', err.message);
    return res.status(500).json({ error: 'Failed to send chat message.' });
  }
});

router.post('/:id/ask', authenticate, requireFan, async (req, res) => {
  const matchId = parseMatchId(req.params.id);
  if (matchId === null) {
    return res.status(400).json({ error: "Match ID must be a positive integer or 'demo'." });
  }

  const { question, error: validationError } = validateAskInput(req.body);
  if (validationError) {
    return res.status(400).json({ error: validationError });
  }

  const askService = req.app.locals.askService || defaultAskService;

  try {
    const result = await askService.askMatch(matchId, question, {
      userId: req.user?.id,
      history: Array.isArray(req.body?.history) ? req.body.history : undefined,
    });
    if (result.error) {
      return res.status(result.status).json({ error: result.error });
    }
    return res.status(200).json({
      answer: result.answer,
      asOfSeq: result.asOfSeq,
      source: result.source,
      cached: result.cached,
      citations: result.citations || null,
    });
  } catch (err) {
    console.error('Ask the Match error:', err.message);
    return res.status(500).json({ error: 'Failed to answer question.' });
  }
});

export default router;
