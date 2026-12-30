import { NestFactory } from '@nestjs/core';
import { ValidationPipe } from '@nestjs/common';
import { AppModule } from './app.module';
import { SwaggerModule, DocumentBuilder } from '@nestjs/swagger';
import type { NextFunction, Request, Response } from 'express';
import { PerformanceCollector } from './performance/performance.collector';
import { routeKey } from './performance/performance-math';
import { PrometheusMetricsService } from './observability/prometheus-metrics.service';
import {
  SCREEN_HEADER,
  UsageVisitCollector,
  teamBusinessOf,
} from './platform-admin/usage/usage-visit.collector';

async function bootstrap() {
  // rawBody: SSD-MAIL-001 checks Resend's signature over the body exactly as it arrived.
  const app = await NestFactory.create(AppModule, { rawBody: true });
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));

  // Rendimiento: how long each request takes, by its route pattern (never ids, data or who).
  const performance = app.get(PerformanceCollector);
  const prometheusMetrics = app.get(PrometheusMetricsService);
  // Uso de funciones (D-PLT-USO-05 B): which screen each Business's team opened; never who.
  const visits = app.get(UsageVisitCollector);
  app.use((req: Request, res: Response, next: NextFunction) => {
    const started = process.hrtime.bigint();
    res.on('finish', () => {
      const ms = Number(process.hrtime.bigint() - started) / 1e6;
      const pattern = (req.route as { path?: string } | undefined)?.path;
      const route = pattern ? `${req.baseUrl}${pattern}` : undefined;
      performance.record(routeKey(req.method, route), res.statusCode, ms);
      prometheusMetrics.observeHttpRequest(
        req.method,
        route ?? 'unmatched',
        res.statusCode,
        ms / 1000,
      );
      if (res.statusCode < 400) visits.record(teamBusinessOf(req), req.headers[SCREEN_HEADER]);
    });
    next();
  });

  // CORS_ORIGINS is a comma-separated list of allowed origins (e.g.
  // 'https://otrarondamas.wapsell.com'). If not configured, it falls back to
  // the Vite ports in local development.
  const corsOrigins = process.env.CORS_ORIGINS
    ? process.env.CORS_ORIGINS.split(',').map((o) => o.trim())
    : ['http://localhost:5173', 'http://localhost:5174'];
  app.enableCors({
    origin: corsOrigins,
    credentials: true,
  });

  const config = new DocumentBuilder()
    .setTitle('Otra Roonda Más API')
    .setDescription('The Otra Roonda Más API description')
    .setVersion('1.0')
    .addBearerAuth()
    .build();
  const document = SwaggerModule.createDocument(app, config);
  SwaggerModule.setup('api/docs', app, document);

  await app.listen(process.env.PORT || 3000);
}
bootstrap();
