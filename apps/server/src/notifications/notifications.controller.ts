import { Body, Controller, Delete, Get, Post, Req, UseGuards } from '@nestjs/common';
import { IsNotEmpty, IsObject, IsString, MaxLength, ValidateNested } from 'class-validator';
import { Type } from 'class-transformer';
import { JwtAuthGuard } from '../auth/jwt-auth.guard.js';
import { BrowserPushSubscription, NotificationsService } from './notifications.service.js';

class SubscriptionKeysDto {
  @IsString() @IsNotEmpty() @MaxLength(512) p256dh!: string;
  @IsString() @IsNotEmpty() @MaxLength(512) auth!: string;
}

class SubscribeDto {
  @IsString() @IsNotEmpty() @MaxLength(2048) endpoint!: string;
  @IsObject() @ValidateNested() @Type(() => SubscriptionKeysDto) keys!: SubscriptionKeysDto;
}

class UnsubscribeDto {
  @IsString() @IsNotEmpty() @MaxLength(2048) endpoint!: string;
}

@Controller('notifications')
export class NotificationsController {
  constructor(private readonly notifications: NotificationsService) {}

  @Get('config') config() {
    return this.notifications.config();
  }

  @Post('subscribe')
  @UseGuards(JwtAuthGuard)
  subscribe(@Req() request: { user: { sub: string } }, @Body() input: SubscribeDto) {
    return this.notifications.subscribe(request.user.sub, input as BrowserPushSubscription);
  }

  @Delete('subscribe')
  @UseGuards(JwtAuthGuard)
  unsubscribe(@Req() request: { user: { sub: string } }, @Body() input: UnsubscribeDto) {
    return this.notifications.unsubscribe(request.user.sub, input.endpoint);
  }
}
