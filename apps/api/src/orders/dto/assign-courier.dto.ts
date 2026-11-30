import { IsUUID } from 'class-validator';

/** Fase 5 — who carries the delivery (a team member of this Business). */
export class AssignCourierDto {
  @IsUUID()
  usuarioId: string;
}
