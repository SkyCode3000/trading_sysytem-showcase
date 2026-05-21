ALTER TABLE bot_orders
    ADD COLUMN IF NOT EXISTS rejection_reason TEXT;

ALTER TABLE paper_orders
    ADD COLUMN IF NOT EXISTS rejection_reason TEXT;
