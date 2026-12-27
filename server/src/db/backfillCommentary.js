import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import pool from './pool.js';
import { createCommentaryService } from '../services/ai.service.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

dotenv.config({ path: path.resolve(__dirname, '../../.env') });

async function runBackfill() {
  const rawMatchId = process.argv[2];
  const matchId = rawMatchId && /^\d+$/.test(rawMatchId) ? Number(rawMatchId) : null;
  const service = createCommentaryService();

  try {
    const summary = await service.backfillMissingCommentary({ matchId, limit: 250 });
    console.log('Commentary backfill complete:', JSON.stringify(summary));
    process.exitCode = 0;
  } catch (err) {
    console.error(`Commentary backfill failed: ${err.message}`);
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
}

runBackfill();
