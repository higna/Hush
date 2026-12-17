import { Controller, Get, Header, HttpCode, HttpStatus, Post, UseGuards } from '@nestjs/common'
import { JwtAuthGuard } from '../auth/jwt-auth.guard.js'
import { HealthService } from './health.service.js'
import { SuperadminGuard } from './superadmin.guard.js'
import { KeepAliveService } from './keep-alive.service.js'
import { apiHomePage, apiLandingPage, healthDashboardPage, healthDashboardScript } from './health-pages.js'

@Controller()
export class ApiRootController {
  @Get()
  @Header('Content-Type', 'text/html; charset=utf-8')
  getWelcome() {
    return apiHomePage()
  }

  @Get('api')
  @Header('Content-Type', 'text/html; charset=utf-8')
  apiReference() {
    return apiLandingPage()
  }
}

@Controller('health')
export class HealthController {
  constructor(
    private readonly health: HealthService,
    private readonly keepAlive: KeepAliveService,
  ) {}

  @Get('ready')
  readiness() {
    return this.health.readiness()
  }

  @Get('live')
  liveness() {
    return this.health.live()
  }

  @Get('data')
  status() {
    return this.health.status()
  }

  @Get('keep-alive')
  @UseGuards(JwtAuthGuard, SuperadminGuard)
  keepAliveState() {
    return this.keepAlive.state()
  }

  @Post('keep-alive/toggle')
  @HttpCode(HttpStatus.OK)
  @UseGuards(JwtAuthGuard, SuperadminGuard)
  toggleKeepAlive() {
    return this.keepAlive.toggle()
  }

  @Post('ping')
  @HttpCode(HttpStatus.OK)
  @UseGuards(JwtAuthGuard, SuperadminGuard)
  pingNow() {
    return this.keepAlive.manualPing()
  }
}

@Controller()
export class PublicHealthController {
  constructor(private readonly health: HealthService) {}

  @Get('health')
  @Header('Content-Type', 'text/html; charset=utf-8')
  dashboard() {
    return healthDashboardPage()
  }

  @Get('health/dashboard.js')
  @Header('Content-Type', 'application/javascript; charset=utf-8')
  dashboardScript() {
    return healthDashboardScript()
  }

  @Get('health/live.json')
  liveData() {
    return this.health.live()
  }

  @Get('health/ready.json')
  readyData() {
    return this.health.readiness()
  }

  @Get('health/data.json')
  statusData() {
    return this.health.status()
  }
}
