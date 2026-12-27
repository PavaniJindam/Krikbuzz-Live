import pool from './pool.js';

const DEMO_MATCH = {
  title: 'India vs Australia (Demo)',
  team_a: 'India',
  team_b: 'Australia',
  overs_limit: 20,
  status: 'live',
  innings: 1,
  batting_team: 'India',
  bowling_team: 'Australia',
  runs: 0,
  wickets: 0,
  legal_balls: 0,
  last_seq: 0,
};

async function seed() {
  try {
    const insertResult = await pool.query(
      `INSERT INTO matches (
        title,
        team_a,
        team_b,
        overs_limit,
        status,
        innings,
        batting_team,
        bowling_team,
        runs,
        wickets,
        legal_balls,
        last_seq
      )
      SELECT
        $1::varchar(150),
        $2::varchar(80),
        $3::varchar(80),
        $4::integer,
        $5::varchar(20),
        $6::smallint,
        $7::varchar(80),
        $8::varchar(80),
        $9::integer,
        $10::smallint,
        $11::integer,
        $12::integer
      WHERE NOT EXISTS (
        SELECT 1
        FROM matches
        WHERE title = $1::varchar(150)
          AND team_a = $2::varchar(80)
          AND team_b = $3::varchar(80)
      )
      RETURNING id, title, status`,
      [
        DEMO_MATCH.title,
        DEMO_MATCH.team_a,
        DEMO_MATCH.team_b,
        DEMO_MATCH.overs_limit,
        DEMO_MATCH.status,
        DEMO_MATCH.innings,
        DEMO_MATCH.batting_team,
        DEMO_MATCH.bowling_team,
        DEMO_MATCH.runs,
        DEMO_MATCH.wickets,
        DEMO_MATCH.legal_balls,
        DEMO_MATCH.last_seq,
      ]
    );

    if (insertResult.rowCount > 0) {
      const match = insertResult.rows[0];
      console.log(`Seeded demo match: #${match.id} "${match.title}" (${match.status}).`);
    } else {
      const existing = await pool.query(
        `SELECT id, title, status
         FROM matches
         WHERE title = $1
           AND team_a = $2
           AND team_b = $3
         LIMIT 1`,
        [DEMO_MATCH.title, DEMO_MATCH.team_a, DEMO_MATCH.team_b]
      );
      const match = existing.rows[0];
      console.log(
        `Demo match already exists (skipped duplicate): #${match.id} "${match.title}" (${match.status}).`
      );
    }

    process.exitCode = 0;
  } catch (err) {
    console.error(`Database seed failed${err.code ? ` [${err.code}]` : ''}: ${err.message}`);
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
}

seed();
