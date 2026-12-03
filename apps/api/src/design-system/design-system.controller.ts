import { Controller, Get, Header, Query, Res } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import { Public } from '../auth/decorators/public.decorator';
import { PlatformAdminService } from '../platform-admin/platform-admin.service';

/**
 * DSM-WAPSELL-001 §9.5 — the published design tokens as CSS. Public: values only, no
 * selectors, the same kind of content as the bundled stylesheet. Asked with `?v=<hash>` of
 * the current version it is cached for a year (a new publish gives a new hash); otherwise for
 * 60 seconds. If the database fails it serves the compiled baseline (§9.2 static fallback).
 */
@ApiTags('design-system')
@Controller('design-system')
export class DesignSystemController {
  constructor(private readonly platform: PlatformAdminService) {}

  @Public()
  @Get('tokens.css')
  @Header('Content-Type', 'text/css; charset=utf-8')
  @Header('X-Content-Type-Options', 'nosniff')
  @ApiOperation({ summary: 'Published design tokens as CSS custom properties' })
  async tokens(@Query('v') v: string | undefined, @Res({ passthrough: true }) res: Response) {
    const { css, hash } = await this.platform.designPublishedCss();
    res.setHeader('ETag', `"${hash}"`);
    res.setHeader(
      'Cache-Control',
      v === hash ? 'public, max-age=31536000, immutable' : 'public, max-age=60',
    );
    return css;
  }

  /** The hash of the published version, for the panel to build `tokens.css?v=<hash>`. */
  @Public()
  @Get('version')
  @Header('Cache-Control', 'public, max-age=30')
  @ApiOperation({ summary: 'Hash of the published design tokens' })
  async version() {
    return { hash: (await this.platform.designPublishedCss()).hash };
  }
}
