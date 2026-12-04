import {
  Controller,
  Get,
  NotFoundException,
  Req,
  Res,
  UnauthorizedException,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { Public } from '../auth/decorators/public.decorator';
import { PrometheusMetricsService } from './prometheus-metrics.service';

@Controller()
export class MetricsController {
  constructor(private readonly metrics: PrometheusMetricsService) {}

  /** Internal scrape endpoint. It is disabled by default and requires a dedicated bearer token. */
  @Public()
  @Get('metrics')
  scrape(@Req() request: Request, @Res() response: Response): void {
    if (!this.metrics.isEnabled()) throw new NotFoundException();
    if (!this.metrics.isAuthorized(request.header('authorization'))) {
      throw new UnauthorizedException();
    }
    response
      .status(200)
      .type('text/plain; version=0.0.4; charset=utf-8')
      .send(this.metrics.render());
  }
}
