-- @handle: noyob, ism asosida avtomatik yaratiladigan nom.
-- Mavjud qatorlar uchun ism + id oxiri asosida vaqtinchalik handle beriladi (noyob bo'lishi uchun).
ALTER TABLE "User" ADD COLUMN "handle" TEXT;

UPDATE "User"
SET "handle" = COALESCE(NULLIF(left(regexp_replace(lower("username"), '[^a-z0-9]', '', 'g'), 12), ''), 'user') || '_' || right("id", 6);

ALTER TABLE "User" ALTER COLUMN "handle" SET NOT NULL;

-- CreateIndex
CREATE UNIQUE INDEX "User_handle_key" ON "User"("handle");
