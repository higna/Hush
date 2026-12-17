import { BadRequestException, Injectable, Logger, OnApplicationBootstrap, UnauthorizedException } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import { JwtService } from '@nestjs/jwt'
import { InjectRepository } from '@nestjs/typeorm'
import { createHmac, randomBytes, randomUUID } from 'node:crypto'
import { OAuth2Client } from 'google-auth-library'
import { IsNull, Repository } from 'typeorm'
import { RefreshTokenEntity } from './refresh-token.entity.js'
import { UserEntity } from './user.entity.js'
import { isTrustedClientOrigin } from '../common/client-origin.js'

type TokenPair = { accessToken: string; refreshToken: string; tokenType: 'Bearer'; user: { id: string; email: string; name: string; avatarUrl: string | null; role: string; isLocal: boolean } }
type LocalPlayerSession = Omit<TokenPair, 'refreshToken'>

@Injectable()
export class AuthService implements OnApplicationBootstrap {
  private readonly google: OAuth2Client
  private readonly logger = new Logger(AuthService.name)

  constructor(
    @InjectRepository(UserEntity) private readonly users: Repository<UserEntity>,
    @InjectRepository(RefreshTokenEntity) private readonly refreshTokens: Repository<RefreshTokenEntity>,
    private readonly jwt: JwtService,
    private readonly config: ConfigService,
  ) {
    this.google = new OAuth2Client(config.get<string>('GOOGLE_CLIENT_ID'))
  }

  onApplicationBootstrap() {
    if (this.config.get<string>('NODE_ENV') === 'production') {
      for (const key of ['JWT_REFRESH_SECRET', 'GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET', 'CLIENT_ORIGIN', 'GOOGLE_REDIRECT_URI']) {
        const value = this.config.get<string>(key)
        if (!value || this.isPlaceholder(value) || (key === 'JWT_REFRESH_SECRET' && value.length < 32)) {
          throw new Error(`${key} must be configured in production.`)
        }
      }
      const redirectUri = this.config.get<string>('GOOGLE_REDIRECT_URI')?.trim()
      let isOrigin = false
      try {
        isOrigin = Boolean(redirectUri) && new URL(redirectUri!).origin === redirectUri
      } catch {
        isOrigin = false
      }
      if (!isOrigin || !isTrustedClientOrigin(redirectUri, this.config.get<string>('CLIENT_ORIGIN'))) {
        throw new Error('GOOGLE_REDIRECT_URI must match an allowed client origin.')
      }
    }
  }

  async signInWithGoogleCode(code: string, origin?: string): Promise<TokenPair> {
    const clientId = this.requiredConfig('GOOGLE_CLIENT_ID')
    const clientSecret = this.requiredConfig('GOOGLE_CLIENT_SECRET')
    const redirectUri = this.assertGoogleRedirectUri(origin)
    let tokens: { id_token?: string }
    try {
      const response = await fetch('https://oauth2.googleapis.com/token', {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ code, client_id: clientId, client_secret: clientSecret, redirect_uri: redirectUri, grant_type: 'authorization_code' }),
        signal: AbortSignal.timeout(10000),
      })
      if (!response.ok) throw new Error('Google token exchange failed')
      tokens = await response.json() as { id_token?: string }
    } catch {
      throw new UnauthorizedException('Google could not complete sign-in.')
    }
    if (!tokens.id_token) throw new UnauthorizedException('Google did not return an ID token.')
    let profile
    try { profile = (await this.google.verifyIdToken({ idToken: tokens.id_token, audience: clientId })).getPayload() }
    catch { throw new UnauthorizedException('Google sign-in could not be verified.') }
    if (!profile?.sub || !profile.email || !profile.email_verified) throw new UnauthorizedException('A verified Google account is required.')

    const email = profile.email.trim().toLowerCase()
    const configuredSuperadmin = this.config.get<string>('SUPERADMIN_EMAIL')?.trim().toLowerCase()
    const role = email === configuredSuperadmin ? 'superadmin' : 'player'
    let user = await this.users.findOne({ where: { googleSubject: profile.sub } })
      || await this.users.findOne({ where: { email } })
    if (!user) {
      user = this.users.create({ googleSubject: profile.sub, email, fullName: profile.name || email.split('@')[0], avatarUrl: profile.picture || null, role })
    } else {
      user.googleSubject = profile.sub
      user.email = email
      user.fullName = profile.name || user.fullName
      user.avatarUrl = profile.picture || user.avatarUrl
      user.role = role
    }
    return this.createSession(await this.users.save(user))
  }

  async signInLocalPlayer(displayName: string): Promise<LocalPlayerSession> {
    const name = displayName.trim()
    if (!name || name.length > 20) throw new BadRequestException('Display name must be 1 to 20 characters.')
    const id = randomUUID()
    const email = `${id}@local.hush.invalid`
    const user = this.users.create({
      googleSubject: `local:${id}`,
      email,
      fullName: name,
      avatarUrl: null,
      role: 'player',
    })
    const saved = await this.users.save(user)
    const accessToken = await this.jwt.signAsync(
      { sub: saved.id, email: saved.email, role: saved.role, tokenType: 'local' },
      { expiresIn: '365d' },
    )
    return {
      accessToken,
      tokenType: 'Bearer',
      user: { id: saved.id, email: saved.email, name: saved.fullName, avatarUrl: null, role: saved.role, isLocal: true },
    }
  }

  async updateLocalDisplayName(userId: string, displayName: string) {
    const name = displayName.trim()
    if (!name || name.length > 20) throw new BadRequestException('Display name must be 1 to 20 characters.')
    const user = await this.users.findOneBy({ id: userId })
    if (!user) throw new UnauthorizedException('Local profile was not found.')
    if (!user.googleSubject.startsWith('local:')) throw new UnauthorizedException('Only a local profile can be renamed here.')
    user.fullName = name
    await this.users.save(user)
    return { id: user.id, email: user.email, name: user.fullName, avatarUrl: user.avatarUrl, role: user.role, isLocal: true }
  }

  async refreshSession(refreshToken?: string): Promise<TokenPair> {
    if (typeof refreshToken !== 'string' || refreshToken.length < 40 || refreshToken.length > 200) {
      throw new UnauthorizedException('Refresh token is invalid.')
    }
    const tokenHash = this.hashRefreshToken(refreshToken)
    const user = await this.refreshTokens.manager.transaction(async manager => {
      const repository = manager.getRepository(RefreshTokenEntity)
      const current = await repository.findOne({ where: { tokenHash }, lock: { mode: 'pessimistic_write' } })
      if (!current || current.revokedAt || current.expiresAt.getTime() <= Date.now()) throw new UnauthorizedException('Refresh token is invalid or expired.')
      const revoked = await repository.update({ id: current.id, revokedAt: IsNull() }, { revokedAt: new Date() })
      if (!revoked.affected) throw new UnauthorizedException('Refresh token has already been used.')
      const account = await manager.getRepository(UserEntity).findOneBy({ id: current.userId })
      if (!account) throw new UnauthorizedException('Account no longer exists.')
      return account
    })
    return this.createSession(user)
  }

  async revokeRefreshSession(refreshToken?: string) {
    if (!refreshToken) return
    await this.refreshTokens.update({ tokenHash: this.hashRefreshToken(refreshToken), revokedAt: IsNull() }, { revokedAt: new Date() })
  }

  refreshCookieMaxAge() {
    return this.durationMs(this.config.get<string>('JWT_REFRESH_EXPIRES_IN', '30d'))
  }

  private async createSession(user: UserEntity): Promise<TokenPair> {
    const accessToken = await this.jwt.signAsync(
      { sub: user.id, email: user.email, role: user.role, tokenType: 'access' },
      { expiresIn: this.config.get<string>('JWT_ACCESS_EXPIRES_IN', '15m') as never },
    )
    const refreshToken = randomBytes(48).toString('base64url')
    const expiresAt = new Date(Date.now() + this.refreshCookieMaxAge())
    await this.refreshTokens.save(this.refreshTokens.create({ userId: user.id, tokenHash: this.hashRefreshToken(refreshToken), expiresAt, revokedAt: null }))
    return {
      accessToken,
      refreshToken,
      tokenType: 'Bearer',
      user: { id: user.id, email: user.email, name: user.fullName, avatarUrl: user.avatarUrl, role: user.role, isLocal: user.googleSubject.startsWith('local:') },
    }
  }

  private hashRefreshToken(token: string) {
    const secret = this.config.get<string>('JWT_REFRESH_SECRET') || 'local-hush-refresh-secret-change-me'
    return createHmac('sha256', secret).update(token).digest('hex')
  }

  private requiredConfig(key: string) {
    const value = this.config.get<string>(key)
    if (!value || this.isPlaceholder(value)) throw new UnauthorizedException(`${key} is not configured.`)
    return value
  }

  private isPlaceholder(value: string) {
    return value.startsWith('your-') || value.startsWith('replace-with-') || value === 'change-me'
  }

  assertClientOrigin(origin?: string) {
    if (!origin || !isTrustedClientOrigin(origin, this.config.get<string>('CLIENT_ORIGIN'))) {
      throw new UnauthorizedException('Client origin is not allowed.')
    }
    return origin
  }

  private assertGoogleRedirectUri(origin?: string) {
    const clientOrigin = this.assertClientOrigin(origin)
    const configuredRedirectUri = this.config.get<string>('GOOGLE_REDIRECT_URI')?.trim()
    if (configuredRedirectUri && configuredRedirectUri !== clientOrigin) {
      throw new UnauthorizedException('Google redirect URI does not match the client origin.')
    }
    return configuredRedirectUri || clientOrigin
  }

  private durationMs(value: string) {
    const match = value.match(/^(\d+)(s|m|h|d)$/)
    if (!match) throw new Error('JWT_REFRESH_EXPIRES_IN must be seconds, minutes, hours, or days (for example 30d).')
    const scale = { s: 1000, m: 60_000, h: 3_600_000, d: 86_400_000 }[match[2] as 's' | 'm' | 'h' | 'd']
    return Number(match[1]) * scale
  }
}
