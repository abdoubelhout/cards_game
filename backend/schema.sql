CREATE TABLE IF NOT EXISTS settings (id int PRIMARY KEY DEFAULT 1, pairs int DEFAULT 6, "memorizeSeconds" int DEFAULT 10, "maxMistakes" int DEFAULT 5,
  attempts int DEFAULT 2, "delayMs" int DEFAULT 900, active boolean DEFAULT true, mode text DEFAULT 'NONE' CHECK (mode IN ('NONE','GIFT','DISCOUNT')),
  "discountTitle" text, "discountText" text, "promoCode" text);
CREATE TABLE IF NOT EXISTS screens (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), orientation text NOT NULL CHECK (orientation IN ('HORIZONTAL','VERTICAL')), token text UNIQUE NOT NULL);
CREATE TABLE IF NOT EXISTS users (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), "fullName" text NOT NULL, phone text UNIQUE NOT NULL, email text,
  "attemptsUsed" int DEFAULT 0, "createdAt" timestamptz DEFAULT now());
CREATE TABLE IF NOT EXISTS cards (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), name text NOT NULL, image text NOT NULL, active boolean DEFAULT true);
CREATE TABLE IF NOT EXISTS products (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), name text NOT NULL, image text, quantity int DEFAULT 0 CHECK (quantity >= 0));
CREATE TABLE IF NOT EXISTS games (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), "userId" uuid REFERENCES users, "screenId" uuid REFERENCES screens,
  layout jsonb NOT NULL, matched int[] DEFAULT '{}', first int, mistakes int DEFAULT 0, "maxMistakes" int, status text DEFAULT 'PLAYING',
  "playStart" timestamptz NOT NULL, "createdAt" timestamptz DEFAULT now(), reward jsonb);
INSERT INTO settings (id) VALUES (1) ON CONFLICT DO NOTHING;

ALTER TABLE games ADD COLUMN IF NOT EXISTS "endedAt" timestamptz;
