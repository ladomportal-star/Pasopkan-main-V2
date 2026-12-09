-- Contact details the user types on Edit Profile, separate from the verified sign-in
-- email/phone (which stay in "email", "authEmail" and the unique "phone"). Not used to
-- sign in or to find an account. Each can be changed once every 30 days.
ALTER TABLE "User" ADD COLUMN "contactEmail" TEXT;
ALTER TABLE "User" ADD COLUMN "contactPhone" TEXT;
ALTER TABLE "User" ADD COLUMN "contactEmailChangedAt" TIMESTAMPTZ(3);
ALTER TABLE "User" ADD COLUMN "contactPhoneChangedAt" TIMESTAMPTZ(3);
