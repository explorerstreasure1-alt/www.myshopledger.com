@echo off
REM ============================================================
REM Auth geliştirme/test sunucusu — port 3002
REM ============================================================
REM Yalnızca YEREL tailor_ledger_dev test veritabanını kullanır;
REM .env.local'e DOKUNMAZ (process ortam değişkeni enjekte eder).
REM
REM NOT: Next.js aynı proje için tek dev sunucusuna izin verir.
REM 3001'deki ana sunucu çalışıyorsa önce onu durdurun:
REM   taskkill /PID <pid> /F   (pid'i .next\dev\logs\next-development.log çıktısından bulun)
REM
REM Kullanım:  cmd /c scripts\dev-auth-server.cmd
REM Test:      node scripts/test-auth-e2e.mjs
REM ============================================================
set "DATABASE_URL=postgresql://postgres:postgres@127.0.0.1:5432/tailor_ledger_dev"
REM Kayıt rate limitini 3'e düşür: e2e testi rate limit'i de doğrular
set "AUTH_RATE_REGISTER=3"
REM Şifre kurtarma penceresi 6: e2e testi yanlış simge(1) + yanlış PIN×5 + 429 doğrulaması yapar
set "AUTH_RATE_FORGOT=6"
set "NEXT_PUBLIC_APP_URL=http://localhost:3002"
npx next dev -p 3002