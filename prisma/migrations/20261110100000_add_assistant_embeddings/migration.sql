-- Reconcile Prisma Postgres-managed extension so migration history matches the database
CREATE EXTENSION IF NOT EXISTS "prisma_postgres";

-- CreateExtension
CREATE EXTENSION IF NOT EXISTS "vector";

-- CreateTable
CREATE TABLE "assistant_embeddings" (
    "id" TEXT NOT NULL,
    "content" TEXT,
    "metadata" JSONB,
    "embedding" vector NOT NULL,

    CONSTRAINT "assistant_embeddings_pkey" PRIMARY KEY ("id")
);
