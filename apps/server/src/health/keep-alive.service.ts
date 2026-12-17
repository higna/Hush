import {
  HttpException,
  HttpStatus,
  Injectable,
  Logger,
  OnApplicationBootstrap,
  OnApplicationShutdown,
  ServiceUnavailableException,
} from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import { InjectRepository } from '@nestjs/typeorm'
import { Repository } from 'typeorm'
import { HealthSettingsEntity } from './health-settings.entity.js'

const INTERVAL_MINUTES = 10
const PING_TIMEOUT_MS = 10_000

@Injectable()
export class KeepAliveService implements OnApplicationBootstrap, OnApplicationShutdown {
  private readonly logger = new Logger(KeepAliveService.name)
  private enabled: boolean
  private lastPingAt: Date | null = null
  private lastPingOk = false
  private lastPingError: string | null = null
  private pingCount = 0
  private lastToggleAt = 0
  private lastManualPingAt = 0
  private timer: ReturnType<typeof setInterval> | undefined
  private readonly pingUrl: string

  constructor(
    private readonly config: ConfigService,
    @InjectRepository(HealthSettingsEntity)
    private readonly settings: Repository<HealthSettingsEntity>,
  ) {
    this.enabled = config.get<string>('KEEP_ALIVE_ENABLED') !== 'false'
    const port = config.get<string>('PORT', '5500')
    const base = (config.get<string>('BACKEND_URL', `http://localhost:${port}`) || `http://localhost:${port}`)
      .trim()
      .replace(/\/api\/?$/i, '')
      .replace(/\/$/, '')
    const path = config.get<string>('KEEP_ALIVE_PING_PATH', '/health/live.json')
    this.pingUrl = `${base}${path.startsWith('/') ? path : `/${path}`}`
  }

  async onApplicationBootstrap() {
    try {
      const saved = await this.settings.findOneBy({ id: 1 })
      if (saved?.keepAliveEnabled !== null && saved?.keepAliveEnabled !== undefined) {
        this.enabled = saved.keepAliveEnabled
      } else if (saved) {
        saved.keepAliveEnabled = this.enabled
        await this.settings.save(saved)
      }
    } catch (error) {
      const message = this.errorMessage(error)
      if (/relation ["']?health_settings["']? does not exist/i.test(message)) {
        this.logger.error(`health_settings is missing. Run npm run db:migrate or set DB_MIGRATIONS_RUN=true before starting the API. ${message}`)
      } else {
        this.logger.warn(`Could not load keep-alive setting; using environment default: ${message}`)
      }
    }
    this.logger.log(`Keep-alive ${this.enabled ? 'enabled' : 'disabled'} (${INTERVAL_MINUTES}-minute interval) -> ${this.pingUrl}`)
    this.timer = setInterval(() => {
      if (this.enabled) void this.pingNow()
    }, INTERVAL_MINUTES * 60_000)
    this.timer.unref?.()
  }

  onApplicationShutdown() {
    if (this.timer) clearInterval(this.timer)
  }

  async pingNow() {
    const at = new Date()
    this.pingCount += 1
    const controller = new AbortController()
    const timeout = setTimeout(() => controller.abort(), PING_TIMEOUT_MS)
    try {
      const response = await fetch(this.pingUrl, { signal: controller.signal, cache: 'no-store' })
      this.lastPingAt = at
      this.lastPingOk = response.ok
      this.lastPingError = response.ok ? null : `HTTP ${response.status}`
      const message = `Keep-alive ping ${this.pingUrl} -> ${response.status}`
      response.ok ? this.logger.log(message) : this.logger.warn(message)
    } catch (error) {
      this.lastPingAt = at
      this.lastPingOk = false
      this.lastPingError = this.errorMessage(error)
      this.logger.warn(`Keep-alive ping failed: ${this.lastPingError}`)
    } finally {
      clearTimeout(timeout)
    }
    return { ok: this.lastPingOk, error: this.lastPingError, url: this.pingUrl, at: at.toISOString() }
  }

  async manualPing() {
    const now = Date.now()
    if (now - this.lastManualPingAt < 2_000) {
      throw new HttpException('Wait a moment before sending another ping.', HttpStatus.TOO_MANY_REQUESTS)
    }
    this.lastManualPingAt = now
    return this.pingNow()
  }

  async toggle() {
    const now = Date.now()
    if (now - this.lastToggleAt < 2_000) {
      throw new HttpException('Wait a moment before changing keep-alive again.', HttpStatus.TOO_MANY_REQUESTS)
    }
    const next = !this.enabled
    let settings = await this.settings.findOneBy({ id: 1 })
    if (!settings) {
      settings = this.settings.create({
        id: 1,
        liveRefreshEnabled: true,
        refreshIntervalSeconds: 600,
        keepAliveEnabled: next,
      })
    } else {
      settings.keepAliveEnabled = next
    }
    try {
      await this.settings.save(settings)
    } catch (error) {
      this.logger.error(`Could not persist keep-alive setting: ${this.errorMessage(error)}`)
      throw new ServiceUnavailableException('Keep-alive setting could not be saved. Check the database connection and try again.')
    }
    this.enabled = next
    this.lastToggleAt = now
    this.logger.log(`Keep-alive ${this.enabled ? 'enabled' : 'disabled'} by superadmin`)
    if (this.enabled) await this.pingNow()
    return this.state()
  }

  state() {
    return {
      enabled: this.enabled,
      intervalMinutes: INTERVAL_MINUTES,
      lastPingAt: this.lastPingAt?.toISOString() ?? null,
      lastPingOk: this.lastPingOk,
      lastPingError: this.lastPingError,
      pingCount: this.pingCount,
      pingUrl: this.pingUrl,
    }
  }

  private errorMessage(error: unknown) {
    return error instanceof Error ? error.message : String(error)
  }
}
