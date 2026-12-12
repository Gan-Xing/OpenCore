import { json } from 'body-parser';
import { NestFactory } from '@nestjs/core';
import {
  applyApiFoundation,
  setupOpenApi,
  StructuredLogger,
} from '@opencore/core';
import { AppModule } from './app/app.module';
import { loadRuntimeConfig } from './platform/config/runtime-config';

async function bootstrap() {
  const config = loadRuntimeConfig();
  const logger = new StructuredLogger(config.serviceName);
  const app = await NestFactory.create(AppModule);

  applyApiFoundation(app, config);
  // Only dynamic definitions and spreadsheet uploads need a larger JSON body.
  // Keep the default parser and its smaller limit for all other routes.
  const studioParser = json({ limit: '2mb' });
  app.use('/' + config.globalPrefix + '/tools/studio', studioParser.bind(null));
  setupOpenApi(app, config);

  if (config.host) {
    await app.listen(config.port, config.host);
  } else {
    await app.listen(config.port);
  }
  logger.info('api.ready', {
    host: config.host ?? '0.0.0.0',
    port: config.port,
    globalPrefix: config.globalPrefix,
    swaggerEnabled: config.swaggerEnabled,
  });
  logger.info('api.health.live', {
    path: '/health/live',
  });
  logger.info('api.health.ready', {
    path: '/health/ready',
  });

  if (config.swaggerEnabled) {
    logger.info('api.openapi.ready', {
      path: `/${config.swaggerPath}`,
    });
  }
}

void bootstrap();
