import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

export interface GroqMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

@Injectable()
export class GroqService {
  private readonly logger = new Logger(GroqService.name);
  private readonly keys: string[];
  private readonly models: string[];
  private keyIndex = 0;

  constructor(config: ConfigService) {
    this.keys = (config.get<string>('GROQ_API_KEYS', '') || '')
      .split(/[\r\n,]+/)
      .map((key) => key.trim())
      .filter(Boolean);
    if (this.keys.length === 0) {
      const key = config.get<string>('GROQ_API_KEY', '')?.trim();
      if (key) this.keys.push(key);
    }

    this.models = (config.get<string>('GROQ_MODELS', '') || '')
      .split(/[\r\n,]+/)
      .map((model) => model.trim())
      .filter(Boolean);
    if (this.models.length === 0) this.models.push('llama-3.3-70b-versatile');

    this.logger.log(`Groq configured: ${this.keys.length} key(s), ${this.models.length} model(s)`);
    if (this.keys.length === 0) this.logger.warn('No Groq API keys configured; Hush Bot will use fallback replies.');
  }

  get available() {
    return this.keys.length > 0;
  }

  async complete(
    messages: GroqMessage[],
    options: { timeoutMs?: number; maxAttempts?: number; firstModelOnly?: boolean } = {},
  ): Promise<string> {
    if (!this.available) throw new Error('Groq is not configured.');

    let lastError: unknown;
    const models = options.firstModelOnly ? this.models.slice(0, 1) : this.models;
    for (const model of models) {
      const attempts = Math.min(this.keys.length, options.maxAttempts ?? this.keys.length);
      for (let attempt = 0; attempt < attempts; attempt += 1) {
        const key = this.keys[this.keyIndex % this.keys.length];
        this.keyIndex = (this.keyIndex + 1) % this.keys.length;
        try {
          const response = await fetch('https://api.groq.com/openai/v1/chat/completions', {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${key}`,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({ model, messages, temperature: 0.75, max_tokens: 160 }),
            signal: AbortSignal.timeout(options.timeoutMs ?? 20000),
          });
          const data = await response.json() as {
            choices?: { message?: { content?: unknown } }[];
            error?: { message?: string };
          };
          if (!response.ok) {
            throw new Error(`Groq returned ${response.status}${data.error?.message ? `: ${data.error.message}` : ''}`);
          }
          const content = data.choices?.[0]?.message?.content;
          if (typeof content === 'string' && content.trim()) return content.trim();
          throw new Error('Groq returned an empty response.');
        } catch (error) {
          lastError = error;
          const detail = error instanceof Error ? error.message.slice(0, 240) : 'Unknown Groq error';
          this.logger.warn(`Groq request failed for model ${model}, key attempt ${attempt + 1}: ${detail}`);
        }
      }
    }

    throw lastError instanceof Error ? lastError : new Error('All Groq keys failed.');
  }
}
