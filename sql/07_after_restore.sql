-- Run after loading a backup into a rebuilt database (01 to 06, 08, 06 again,
-- then your data, then this). Safe to run again at any time.
--
-- Loading rows with their original ids doesn't move the counters that number
-- new rows, so the next insert would reuse an id and fail. This moves each
-- counter up to its table's highest id. It never moves one back, and it
-- changes no rows.

DO $$
DECLARE
  r RECORD;
BEGIN
  FOR r IN
    SELECT c.oid::regclass AS table_name, a.attname AS id_column,
           pg_get_serial_sequence(c.oid::regclass::text, a.attname) AS seq
    FROM pg_class c
    JOIN pg_attribute a ON a.attrelid = c.oid AND a.attnum > 0 AND NOT a.attisdropped
    WHERE c.relnamespace = 'public'::regnamespace
      AND c.relkind = 'r'
      AND pg_get_serial_sequence(c.oid::regclass::text, a.attname) IS NOT NULL
  LOOP
    EXECUTE format(
      'SELECT setval(%L, m.max_id) FROM (SELECT MAX(%I) AS max_id FROM %s) m, %s s WHERE m.max_id >= s.last_value',
      r.seq, r.id_column, r.table_name, r.seq
    );
  END LOOP;
END $$;
