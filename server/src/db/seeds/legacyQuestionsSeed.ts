import { pool } from '../../config/database.js';
import { seedLegacyQuestions } from '../../services/legacy/questionService.js';

async function main() {
  try {
    const result = await seedLegacyQuestions();
    console.log(`Legacy questions seeded: ${result.inserted} inserted, ${result.skipped} skipped`);
  } finally {
    await pool.end();
  }
}

main().catch((err) => {
  console.error('Seed failed:', err);
  process.exit(1);
});
