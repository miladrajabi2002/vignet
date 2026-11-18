-- H-9: a showcase card is public only with the customer's recorded consent.
ALTER TABLE "ShowcaseEntry" ADD COLUMN "consent" TEXT;
ALTER TABLE "ShowcaseEntry" ADD COLUMN "consentAt" TIMESTAMP(3);
