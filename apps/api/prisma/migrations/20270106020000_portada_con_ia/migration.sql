-- OR-B4-070: the covers drawn with AI are logged with their own use; they share the plan's
-- monthly requests with the logos.
ALTER TYPE "UsoLecturaIA" ADD VALUE IF NOT EXISTS 'PORTADA';
