-- SPEC-MSG-001 D-MSG-09 A (Owner, 2026-12-28): borra "Message"."readAt" y "Message"."deliveredAt",
-- que ningún código escribe. La lectura de un mensaje vive en "ConversationReadState" y
-- "MessageReadReceipt". NO MERGEAR ANTES DEL 2/1 (D-DEV-02): va con el backup de ese día.
--
-- Si algún mensaje tiene alguna de las dos fechas, la migración se detiene sin borrar nada.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM "Message" WHERE "readAt" IS NOT NULL OR "deliveredAt" IS NOT NULL) THEN
    RAISE EXCEPTION 'D-MSG-09: hay mensajes con "readAt" o "deliveredAt"; no se borran. Revisarlos antes.';
  END IF;
END $$;

ALTER TABLE "Message" DROP COLUMN "readAt",
DROP COLUMN "deliveredAt";
