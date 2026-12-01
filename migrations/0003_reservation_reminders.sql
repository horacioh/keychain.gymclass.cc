ALTER TABLE reservations ADD COLUMN last_link_renewal_at INTEGER;
ALTER TABLE reservations ADD COLUMN resend_newest_at INTEGER;
ALTER TABLE reservations ADD COLUMN resend_second_at INTEGER;
ALTER TABLE reservations ADD COLUMN resend_third_at INTEGER;
ALTER TABLE reservations ADD COLUMN reminder_link_expires_at INTEGER;
ALTER TABLE reservations ADD COLUMN reminder_sent_at TEXT;

CREATE INDEX reservations_due_reminder ON reservations(created_at)
  WHERE status = 'sin_verificar' AND reminder_sent_at IS NULL AND idempotency_key IS NOT NULL;
