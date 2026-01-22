ALTER TABLE bot_orders
    ADD COLUMN IF NOT EXISTS filled_qty DOUBLE PRECISION NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS avg_fill_price DOUBLE PRECISION;

CREATE UNIQUE INDEX IF NOT EXISTS idx_bot_orders_unique
    ON bot_orders (bot_id, order_id);
