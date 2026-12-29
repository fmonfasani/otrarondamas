import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { CanonicalPermission } from '../../authorization/canonical-permission.decorator';
import { PlatformAdminGuard } from '../platform-admin.guard';
import { BaseCatalogProposalsAdminService } from './base-catalog-proposals-admin.service';
import {
  ApproveBaseProposalDto,
  ListBaseProposalsDto,
  RejectBaseProposalDto,
} from './catalogos-base.dto';

/** F1e E5 — Wapsell approves (into a base catalog) or rejects the proposals. */
@Controller('platform-admin/catalogos-base-propuestas')
@UseGuards(PlatformAdminGuard)
export class BaseCatalogProposalsAdminController {
  constructor(private readonly proposals: BaseCatalogProposalsAdminService) {}

  @CanonicalPermission('PLATFORM_BUSINESSES_VIEW')
  @Get()
  list(@Query() query: ListBaseProposalsDto) {
    return this.proposals.list(query.estado);
  }

  @CanonicalPermission('PLATFORM_BUSINESSES_MANAGE')
  @Post(':id/aprobar')
  approve(@Param('id', ParseUUIDPipe) id: string, @Body() dto: ApproveBaseProposalDto) {
    return this.proposals.approve(id, dto.catalogoId);
  }

  @CanonicalPermission('PLATFORM_BUSINESSES_MANAGE')
  @Post(':id/rechazar')
  reject(@Param('id', ParseUUIDPipe) id: string, @Body() dto: RejectBaseProposalDto) {
    return this.proposals.reject(id, dto.motivo);
  }
}
