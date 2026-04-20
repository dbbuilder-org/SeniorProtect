import { pool } from '../../config/database.js';

export const TEST_USER_ID = 'user_test_integration_001';
export const TEST_USER_EMAIL = 'test@seniorprotect.test';
export const TEST_USER_NAME = 'Dorothy Test';

export async function createTestUser(): Promise<void> {
  await pool.query(
    `INSERT INTO users (id, email, display_name)
     VALUES ($1, $2, $3)
     ON CONFLICT (id) DO NOTHING`,
    [TEST_USER_ID, TEST_USER_EMAIL, TEST_USER_NAME]
  );
}

export async function cleanupTestUser(): Promise<void> {
  await pool.query('DELETE FROM threat_checks WHERE user_id = $1', [TEST_USER_ID]);
  await pool.query('DELETE FROM users WHERE id = $1', [TEST_USER_ID]);
}
