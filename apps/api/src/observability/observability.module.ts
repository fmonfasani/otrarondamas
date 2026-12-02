import { Global, Module } from '@nestjs/common';
import { MetricsController } from './metrics.controller';
import { PrometheusMetricsService } from './prometheus-metrics.service';

@Global()
@Module({
  controllers: [MetricsController],
  providers: [PrometheusMetricsService],
  exports: [PrometheusMetricsService],
})
export class ObservabilityModule {}
