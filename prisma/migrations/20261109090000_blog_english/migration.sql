-- English blog on vigent.me: each post and category carries its own English text.
ALTER TABLE "BlogPost" ADD COLUMN "enTitle" TEXT;
ALTER TABLE "BlogPost" ADD COLUMN "enExcerpt" TEXT;
ALTER TABLE "BlogPost" ADD COLUMN "enContent" TEXT;
ALTER TABLE "BlogPost" ADD COLUMN "enSeoTitle" TEXT;
ALTER TABLE "BlogPost" ADD COLUMN "enSeoDescription" TEXT;
ALTER TABLE "BlogPost" ADD COLUMN "enSeoKeywords" TEXT[] DEFAULT ARRAY[]::TEXT[];
ALTER TABLE "BlogPost" ADD COLUMN "enReadingMinutes" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "BlogCategory" ADD COLUMN "nameEn" TEXT;
ALTER TABLE "BlogCategory" ADD COLUMN "descriptionEn" TEXT;
