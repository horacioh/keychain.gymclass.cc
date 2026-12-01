ALTER TABLE reservations RENAME TO reservations_legacy;

CREATE TABLE reservations (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  language TEXT NOT NULL CHECK (language IN ('en', 'es')),
  name TEXT NOT NULL,
  email TEXT NOT NULL,
  phone TEXT NOT NULL,
  delivery TEXT NOT NULL CHECK (delivery IN ('pickup', 'shipping')),
  street TEXT,
  postal_code TEXT,
  city TEXT,
  notes TEXT NOT NULL,
  items TEXT NOT NULL CHECK (json_valid(items)),
  subtotal INTEGER NOT NULL CHECK (subtotal >= 0),
  shipping INTEGER NOT NULL CHECK (shipping >= 0),
  status TEXT NOT NULL DEFAULT 'sin_verificar' CHECK (status IN ('sin_verificar', 'pendiente', 'confirmado', 'entregado', 'cancelado')),
  supplier_ordered INTEGER NOT NULL DEFAULT 0 CHECK (supplier_ordered IN (0, 1)),
  idempotency_key TEXT UNIQUE,
  payload_hash TEXT,
  verification_expires_at INTEGER,
  verified_at TEXT,
  email_sent_at TEXT
);

INSERT INTO reservations (
  id, created_at, language, name, email, phone, delivery, street, postal_code, city, notes, items, subtotal, shipping,
  status, supplier_ordered, verified_at
)
SELECT id, created_at, language, name, email, phone, delivery, street, postal_code, city, notes, items, subtotal, shipping,
  status, supplier_ordered, created_at FROM reservations_legacy;

DROP TABLE reservations_legacy;

CREATE TABLE reservation_rate_limits (
  client TEXT PRIMARY KEY,
  window_start INTEGER NOT NULL,
  attempts INTEGER NOT NULL
);
CREATE INDEX reservation_rate_window ON reservation_rate_limits(window_start);
