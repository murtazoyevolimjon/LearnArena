-- AlterTable
ALTER TABLE "PdfImport" ADD COLUMN     "defaultDifficulty" "Difficulty",
ADD COLUMN     "generateAnswers" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "processedChunks" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "topicId" TEXT,
ADD COLUMN     "useAi" BOOLEAN NOT NULL DEFAULT true;

-- AlterTable
ALTER TABLE "Question" ADD COLUMN     "aiGenerated" BOOLEAN NOT NULL DEFAULT false;
