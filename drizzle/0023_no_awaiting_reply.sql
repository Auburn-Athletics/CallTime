-- Jake (2026-10-13): no "awaiting reply" step; anyone scheduled is on the game.
UPDATE "shifts" SET "status" = 'confirmed' WHERE "status" = 'offered';
