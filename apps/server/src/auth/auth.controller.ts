import { Body, Controller, Patch, Post, Req, Res, UnauthorizedException, UseGuards } from '@nestjs/common'
import type { Request, Response } from 'express'
import { IsNotEmpty, IsString, MaxLength, MinLength } from 'class-validator'
import { AuthService } from './auth.service.js'
import { JwtAuthGuard } from './jwt-auth.guard.js'

class GoogleSignInDto {
  @IsString() @IsNotEmpty() code!: string
}
class LocalPlayerDto { @IsString() @MinLength(1) @MaxLength(20) displayName!: string }
class ProfileDto { @IsString() @MinLength(1) @MaxLength(20) displayName!: string }

const REFRESH_COOKIE = 'hush_refresh'

@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  @Post('google')
  async signIn(@Body() input: GoogleSignInDto, @Req() request: Request, @Res({ passthrough: true }) response: Response) {
    this.assertBrowserRequest(request)
    return this.writeSessionCookie(await this.auth.signInWithGoogleCode(input.code, request.get('origin')), response)
  }

  @Post('local')
  async signInLocal(@Body() input: LocalPlayerDto, @Req() request: Request) {
    this.assertBrowserRequest(request)
    return this.auth.signInLocalPlayer(input.displayName)
  }

  @Patch('profile')
  @UseGuards(JwtAuthGuard)
  updateProfile(@Body() input: ProfileDto, @Req() request: Request) {
    this.assertBrowserRequest(request)
    return this.auth.updateDisplayName((request as Request & { user: { sub: string } }).user.sub, input.displayName)
  }

  @Post('refresh')
  async refresh(@Req() request: Request, @Res({ passthrough: true }) response: Response) {
    this.assertBrowserRequest(request)
    const token = this.readRefreshCookie(request)
    return this.writeSessionCookie(await this.auth.refreshSession(token), response)
  }

  @Post('logout')
  async logout(@Req() request: Request, @Res({ passthrough: true }) response: Response) {
    this.assertBrowserRequest(request)
    await this.auth.revokeRefreshSession(this.readRefreshCookie(request))
    response.clearCookie(REFRESH_COOKIE, this.cookieOptions())
    return { success: true }
  }

  private writeSessionCookie(session: Awaited<ReturnType<AuthService['signInWithGoogleCode']>>, response: Response) {
    response.cookie(REFRESH_COOKIE, session.refreshToken, {
      ...this.cookieOptions(),
      maxAge: this.auth.refreshCookieMaxAge(),
    })
    const { refreshToken: _refreshToken, ...publicSession } = session
    return publicSession
  }

  private readRefreshCookie(request: Request) {
    const prefix = `${REFRESH_COOKIE}=`
    const pair = request.headers.cookie?.split(';').map(value => value.trim()).find(value => value.startsWith(prefix))
    if (!pair) return undefined
    try { return decodeURIComponent(pair.slice(prefix.length)) }
    catch { return undefined }
  }

  private cookieOptions() {
    const production = process.env.NODE_ENV === 'production'
    return {
      httpOnly: true,
      secure: production,
      sameSite: production ? 'none' as const : 'lax' as const,
      path: '/api/auth',
    }
  }

  private assertBrowserRequest(request: Request) {
    if (request.get('X-Requested-With') !== 'XmlHttpRequest') throw new UnauthorizedException('Browser request is invalid.')
    this.auth.assertClientOrigin(request.get('origin'))
  }
}
