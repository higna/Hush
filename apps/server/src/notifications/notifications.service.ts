import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import * as webPush from 'web-push';
import { In, Repository } from 'typeorm';
import { PushSubscriptionEntity } from './push-subscription.entity.js';

export type HushNotification = {
  title: string;
  body: string;
  url: string;
  tag?: string;
};

export type BrowserPushSubscription = {
  endpoint: string;
  keys: { p256dh: string; auth: string };
};

@Injectable()
export class NotificationsService {
  private readonly logger = new Logger(NotificationsService.name);
  private readonly vapidPublicKey: string;
  private readonly vapidPrivateKey: string;
  private readonly vapidSubject: string;

  constructor(
    @InjectRepository(PushSubscriptionEntity) private readonly subscriptions: Repository<PushSubscriptionEntity>,
    config: ConfigService,
  ) {
    this.vapidPublicKey = config.get<string>('VAPID_PUBLIC_KEY') || '';
    this.vapidPrivateKey = config.get<string>('VAPID_PRIVATE_KEY') || '';
    this.vapidSubject = config.get<string>('VAPID_SUBJECT') || '';
    if (this.isAvailable()) {
      webPush.setVapidDetails(this.vapidSubject, this.vapidPublicKey, this.vapidPrivateKey);
    }
  }

  config() {
    return {
      enabled: this.isAvailable(),
      publicKey: this.isAvailable() ? this.vapidPublicKey : null,
    };
  }

  async subscribe(userId: string, subscription: BrowserPushSubscription) {
    let endpoint: URL;
    try {
      endpoint = new URL(subscription.endpoint);
    } catch {
      throw new BadRequestException('The browser push endpoint is invalid.');
    }
    const trustedPushHosts = [
      'fcm.googleapis.com',
      'push.services.mozilla.com',
      'push.services.opera.com',
      'web.push.apple.com',
      'notify.windows.com',
    ];
    if (
      endpoint.protocol !== 'https:' ||
      endpoint.username ||
      endpoint.password ||
      (endpoint.port && endpoint.port !== '443') ||
      !trustedPushHosts.some((host) => endpoint.hostname === host || endpoint.hostname.endsWith(`.${host}`))
    ) {
      throw new BadRequestException('This browser push service is not supported.');
    }
    const existing = await this.subscriptions.findOne({ where: { endpoint: subscription.endpoint } });
    const record = existing || this.subscriptions.create({ endpoint: subscription.endpoint });
    record.userId = userId;
    record.p256dhKey = subscription.keys.p256dh;
    record.authKey = subscription.keys.auth;
    await this.subscriptions.save(record);
    return { subscribed: true };
  }

  async unsubscribe(userId: string, endpoint: string) {
    await this.subscriptions.delete({ userId, endpoint });
    return { subscribed: false };
  }

  async notifyUsers(userIds: string[], notification: HushNotification) {
    if (!this.isAvailable() || !userIds.length) return;
    let records: PushSubscriptionEntity[];
    try {
      records = await this.subscriptions.find({ where: { userId: In([...new Set(userIds)]) } });
    } catch {
      this.logger.warn('Could not load push subscriptions.');
      return;
    }
    await Promise.all(records.map(async (record) => {
      try {
        await webPush.sendNotification({
          endpoint: record.endpoint,
          keys: { p256dh: record.p256dhKey, auth: record.authKey },
        }, JSON.stringify(notification), { TTL: 60 });
      } catch (error) {
        const statusCode = typeof error === 'object' && error !== null && 'statusCode' in error
          ? Number((error as { statusCode?: unknown }).statusCode)
          : 0;
        if (statusCode === 404 || statusCode === 410) {
          try {
            await this.subscriptions.delete({ id: record.id });
          } catch {
            this.logger.warn('Could not remove an expired push subscription.');
          }
          return;
        }
        this.logger.warn(`Could not send push notification (${statusCode || 'network error'}).`);
      }
    }));
  }

  private isAvailable() {
    return Boolean(this.vapidPublicKey && this.vapidPrivateKey && this.vapidSubject);
  }
}
