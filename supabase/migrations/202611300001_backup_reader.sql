-- Provision the password separately so it stays out of Git and migration history.
CREATE ROLE jacked_backup LOGIN BYPASSRLS;
GRANT pg_read_all_data TO jacked_backup;
ALTER ROLE jacked_backup SET default_transaction_read_only = on;
