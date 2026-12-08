-- Converts the float money columns in `trades` and `prices` to fixed-scale BIGINT.
--
--   trades.price          -> price_e4           (x 10^4)
--   trades.quantity       -> quantity_e8        (x 10^8)
--   trades.quote_quantity -> quote_quantity_e2  (paise, recomputed from price x quantity)
--   prices.price          -> price_e4
--   prices.volume         -> volume_e8
--
-- NOT run automatically. Do NOT use `npm run seed:db` to upgrade: it drops both tables.
--
-- Before running:
--   1. Stop engine-server, let database-processor empty the `db_processor` Redis list
--      (`redis-cli LLEN db_processor` returns 0), then stop database-processor.
--   2. Run from the repository root:
--        docker exec -i timescaledb psql -U postgres -d my_local_db -v ON_ERROR_STOP=1 \
--          < database-processor/migrations/001_money_to_integers.sql
--
-- Everything is one transaction: any error leaves the database untouched.
-- The original rows are kept in trades_float_backup and prices_float_backup.

BEGIN;

-- Set to 'on' only if you accept rounding values that really have more decimals
-- than the new scale (float noise such as 0.30000000000000004 is always accepted).
SET LOCAL trado.allow_rounding = 'off';

LOCK TABLE trades, prices IN ACCESS EXCLUSIVE MODE;

-- Banker's rounding. Postgres round(numeric) rounds halves away from zero.
CREATE FUNCTION pg_temp.half_even(x numeric) RETURNS bigint LANGUAGE sql IMMUTABLE AS $$
    SELECT (CASE WHEN abs(x - trunc(x)) = 0.5
                 THEN trunc(x) + mod(trunc(x), 2)
                 ELSE round(x) END)::bigint
$$;

-- True when x (already multiplied by the scale) is further from an integer than float noise.
CREATE FUNCTION pg_temp.loses_precision(x numeric) RETURNS boolean LANGUAGE sql IMMUTABLE AS $$
    SELECT abs(x - round(x)) > abs(x) * 0.00000000000001 + 0.000001
$$;

-- These fail if the backups already exist, which also stops a second run.
CREATE TABLE trades_float_backup AS SELECT * FROM trades;
CREATE TABLE prices_float_backup AS SELECT * FROM prices;

DO $$
DECLARE
    bad_trades bigint;
    bad_prices bigint;
BEGIN
    SELECT count(*) INTO bad_trades FROM trades
    WHERE pg_temp.loses_precision(price::text::numeric * 10000)
       OR pg_temp.loses_precision(quantity::text::numeric * 100000000);

    SELECT count(*) INTO bad_prices FROM prices
    WHERE pg_temp.loses_precision(price::text::numeric * 10000)
       OR pg_temp.loses_precision(volume::text::numeric * 100000000);

    IF bad_trades + bad_prices > 0 AND current_setting('trado.allow_rounding') <> 'on' THEN
        RAISE EXCEPTION '% trades and % prices rows would lose precision. Nothing was changed.',
            bad_trades, bad_prices;
    END IF;
END $$;

-- USING expressions all see the old float values of the row.
ALTER TABLE trades
    ALTER COLUMN price TYPE bigint
        USING pg_temp.half_even(price::text::numeric * 10000),
    ALTER COLUMN quantity TYPE bigint
        USING pg_temp.half_even(quantity::text::numeric * 100000000),
    ALTER COLUMN quote_quantity TYPE bigint
        USING pg_temp.half_even(
            pg_temp.half_even(price::text::numeric * 10000)::numeric
            * pg_temp.half_even(quantity::text::numeric * 100000000)
            * 0.0000000001);

ALTER TABLE trades RENAME COLUMN price TO price_e4;
ALTER TABLE trades RENAME COLUMN quantity TO quantity_e8;
ALTER TABLE trades RENAME COLUMN quote_quantity TO quote_quantity_e2;

ALTER TABLE prices
    ALTER COLUMN price TYPE bigint
        USING pg_temp.half_even(price::text::numeric * 10000),
    ALTER COLUMN volume TYPE bigint
        USING pg_temp.half_even(volume::text::numeric * 100000000);

ALTER TABLE prices RENAME COLUMN price TO price_e4;
ALTER TABLE prices RENAME COLUMN volume TO volume_e8;

-- Summary to eyeball: row counts must match, quote totals should differ only by paise.
SELECT (SELECT count(*) FROM trades_float_backup)               AS trades_before,
       (SELECT count(*) FROM trades)                            AS trades_after,
       (SELECT count(*) FROM prices_float_backup)               AS prices_before,
       (SELECT count(*) FROM prices)                            AS prices_after,
       (SELECT sum(quote_quantity) FROM trades_float_backup)    AS quote_total_before,
       (SELECT sum(quote_quantity_e2) * 0.01 FROM trades)       AS quote_total_after;

COMMIT;
