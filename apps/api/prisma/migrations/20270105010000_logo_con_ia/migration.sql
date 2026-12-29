-- OR-B4-069: the logos drawn with AI are logged in LecturaIA with their own use, so they count
-- against the plan and not against the photo readings of the month.
ALTER TYPE "UsoLecturaIA" ADD VALUE IF NOT EXISTS 'LOGO';
