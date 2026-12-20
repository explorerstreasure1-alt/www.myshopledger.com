/**
 * Yerel auth TEST veritabanını sıfırlar: tailor_ledger_dev
 * =========================================================
 * Yalnızca YEREL test veritabanını siler ve yeniden oluşturur
 * (app_db, nocta ve diğer veritabanlarına DOKUNMAZ).
 * test-auth-e2e.mjs'i temiz durumdan tekrar çalıştırmak için kullanın:
 *   node scripts/reset-auth-testdb.mjs
 */
import pg from "pg";

const pool = new pg.Pool({
  connectionString: "postgresql://postgres:postgres@127.0.0.1:5432/postgres",
  connectionTimeoutMillis: 5000,
});

try {
  await pool.query("drop database if exists tailor_ledger_dev with (force)");
  console.log("tailor_ledger_dev silindi (varsa).");
  await pool.query("create database tailor_ledger_dev");
  console.log("tailor_ledger_dev yeniden oluşturuldu. Temiz test durumuna hazır.");
} finally {
  await pool.end();
}