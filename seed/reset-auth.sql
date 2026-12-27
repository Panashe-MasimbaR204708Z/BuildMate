-- Removes every admin account, invitation, recovery code, audit entry and session.
-- LOCAL DEVELOPMENT AND TESTING ONLY. Run with `npm run db:reset:auth`.
DELETE FROM admin_sessions;
DELETE FROM admin_recovery_codes;
DELETE FROM admin_invites;
DELETE FROM admin_audit;
DELETE FROM admin_users;
DELETE FROM sqlite_sequence WHERE name IN ('admin_users', 'admin_invites', 'admin_recovery_codes', 'admin_audit');
DELETE FROM rate_limits WHERE key LIKE 'signin%' OR key LIKE 'signup%' OR key LIKE 'mfa%' OR key LIKE 'invite%';
