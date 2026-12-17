import 'reflect-metadata'
import express from 'express'
import { Logger } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import { NestFactory } from '@nestjs/core'
import type { NestExpressApplication } from '@nestjs/platform-express'
import { config as loadEnv } from 'dotenv'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { configureApp } from './app.setup.js'
import { getBackendBaseUrl } from './common/backend-url.js'

const logger = new Logger('Bootstrap')
const rootEnvPath = resolve(dirname(fileURLToPath(import.meta.url)), '../../../.env')
loadEnv({ path: rootEnvPath, quiet: true })
loadEnv({ path: `${rootEnvPath}.example`, quiet: true })

async function bootstrap() {
  const { AppModule } = await import('./app.module.js')
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    rawBody: true,
    bodyParser: false,
  })

  app.use(express.json({
    limit: '2mb',
    verify: (request, _response, buffer) => Object.defineProperty(request, 'rawBody', { value: Buffer.from(buffer), configurable: true }),
  }))
  app.use(express.urlencoded({ extended: true, limit: '2mb' }))
  app.enableShutdownHooks()
  configureApp(app, app.get(ConfigService))

  const config = app.get(ConfigService)
  const port = Number(config.get<string>('PORT', '5500'))
  const backendUrl = getBackendBaseUrl(config, String(port))
  const frontendUrl = config.get<string>('CLIENT_ORIGIN', 'http://localhost:5000')
  await app.listen(port, '0.0.0.0')

  logger.log('--------------------------------------------------')
  logger.log('Hush API server started successfully')
  logger.log(`Allowed frontend origin: ${frontendUrl}`)
  logger.log(`Server running on port: ${port}`)
  logger.log(`Welcome page: ${backendUrl}/`)
  logger.log(`API base: ${backendUrl}/api`)
  logger.log(`Health readiness: ${backendUrl}/health/ready.json`)
  logger.log(`Health status: ${backendUrl}/health/data.json`)
  logger.log(`Liveness endpoint: ${backendUrl}/health/live.json`)
  logger.log('--------------------------------------------------')
}

void bootstrap().catch(error => {
  logger.error('Hush API failed to start.', error instanceof Error ? error.stack : String(error))
  process.exitCode = 1
})
