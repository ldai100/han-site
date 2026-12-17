-- Everything needed to print an order by hand.

-- What was ordered, exactly as the catalog described it at order time
-- (model, print file, color, material, AMS slot, print settings), as JSON.
-- Later menu edits don't change what an existing order needs.
ALTER TABLE orders ADD COLUMN print_spec TEXT;

-- The order picture: the toy's 3D model drawn in the ordered color.
-- Made by the grown-up's browser when approving (kids never upload anything).
CREATE TABLE order_pictures (
  code       TEXT PRIMARY KEY REFERENCES orders(code),
  mime       TEXT NOT NULL,
  data       BLOB NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
);
