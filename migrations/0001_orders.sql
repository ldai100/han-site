-- Orders for Han's 3D print shop. No personal info is stored: just picks from preset lists.
CREATE TABLE orders (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  code          TEXT NOT NULL UNIQUE,          -- order code shown to the buyer, e.g. K7QM2
  toy_id        TEXT NOT NULL,
  color_id      TEXT NOT NULL,
  icon_id       TEXT NOT NULL,                 -- the buyer's "pickup animal"
  price_cents   INTEGER NOT NULL,
  print_minutes INTEGER NOT NULL,
  payment       TEXT NOT NULL DEFAULT 'pretend',
  status        TEXT NOT NULL DEFAULT 'requested', -- requested | approved | declined | printed | delivered
  order_day     TEXT NOT NULL,                 -- local date (YYYY-MM-DD) for the daily limit
  created_at    TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
  approved_at   TEXT,
  updated_at    TEXT
);

CREATE INDEX orders_status ON orders (status, approved_at);
CREATE INDEX orders_day ON orders (order_day);
