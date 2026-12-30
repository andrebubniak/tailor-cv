-- CreateTable
CREATE TABLE "Profile" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "tagline" TEXT NOT NULL,
    "content" JSONB NOT NULL,
    "sourceFileName" TEXT,
    "sourceFileKey" TEXT,
    "sourceMimeType" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Profile_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TailoredCv" (
    "id" TEXT NOT NULL,
    "profileId" TEXT,
    "profileName" TEXT NOT NULL,
    "jobTitle" TEXT NOT NULL,
    "company" TEXT,
    "location" TEXT,
    "language" TEXT NOT NULL,
    "jobDescription" TEXT NOT NULL,
    "atsScore" INTEGER NOT NULL,
    "snapshot" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TailoredCv_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "TailoredCv_createdAt_idx" ON "TailoredCv"("createdAt");

-- AddForeignKey
ALTER TABLE "TailoredCv" ADD CONSTRAINT "TailoredCv_profileId_fkey" FOREIGN KEY ("profileId") REFERENCES "Profile"("id") ON DELETE SET NULL ON UPDATE CASCADE;
