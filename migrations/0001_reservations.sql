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
  status TEXT NOT NULL DEFAULT 'pendiente' CHECK (status IN ('pendiente', 'confirmado', 'entregado', 'cancelado')),
  supplier_ordered INTEGER NOT NULL DEFAULT 0 CHECK (supplier_ordered IN (0, 1))
);

CREATE TABLE admin_sessions (
  token_hash TEXT PRIMARY KEY,
  password_tag TEXT NOT NULL,
  expires_at INTEGER NOT NULL
);

CREATE TABLE admin_login_attempts (
  client TEXT PRIMARY KEY,
  window_start INTEGER NOT NULL,
  attempts INTEGER NOT NULL
);
