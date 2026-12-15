export class AuditLogEntryDto {
  id: string;
  businessId: string;
  usuarioId?: string;
  usuarioNombre?: string;
  fechaHora: Date;
  accion: string;
  entidadAfectada: string;
  entidadId?: string;
  valoresAnteriores?: Record<string, unknown>;
  valoresPosteriores?: Record<string, unknown>;
  motivo?: string;
}

export class ListAuditLogsDto {
  data: AuditLogEntryDto[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

export class AuditLogFilterDto {
  businessId?: string;
  usuarioId?: string;
  accion?: string;
  entidadAfectada?: string;
  fechaDesde?: Date;
  fechaHasta?: Date;
  page?: number;
  limit?: number;
}
