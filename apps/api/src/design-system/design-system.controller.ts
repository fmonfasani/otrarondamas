import { Controller, Get, Header } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Public } from '../auth/decorators/public.decorator';
import { BASELINE_CSS, BASELINE_HASH } from './design-tokens.registry';

/**
 * DSM Stage 1: the published tokens as CSS. Public (it is the same as the bundled stylesheet),
 * values only, no selectors. Not linked by the panel yet (DSM-WAPSELL-001 §16, Stage 1).
 */
@ApiTags('design-system')
@Controller('design-system')
export class DesignSystemController {
  @Public()
  @Get('tokens.css')
  @Header('Content-Type', 'text/css; charset=utf-8')
  @Header('Cache-Control', 'public, max-age=300')
  @Header('ETag', `"${BASELINE_HASH}"`)
  @ApiOperation({ summary: 'Design tokens as CSS custom properties (DSM Stage 1, baseline)' })
  tokens(): string {
    return BASELINE_CSS;
  }
}
