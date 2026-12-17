import type { ConfigService } from '@nestjs/config';

export function getBackendBaseUrl(config: ConfigService, port = '5500') {
  const configuredUrl = config.get<string>('BACKEND_URL')?.trim();
  const renderUrl = config.get<string>('RENDER') === 'true'
    ? config.get<string>('RENDER_EXTERNAL_URL')?.trim()
    : undefined;
  const configuredIsLocal = Boolean(configuredUrl && isLoopbackUrl(configuredUrl));
  const selectedUrl = configuredIsLocal && renderUrl
    ? renderUrl
    : configuredUrl || renderUrl || `http://localhost:${port}`;

  return selectedUrl.replace(/\/api\/?$/i, '').replace(/\/+$/, '');
}

function isLoopbackUrl(value: string) {
  try {
    const hostname = new URL(value).hostname.toLowerCase();
    return hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '::1' || hostname === '[::1]';
  } catch {
    return false;
  }
}
