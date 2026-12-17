import { Body, Controller, Post, Req, UseGuards } from '@nestjs/common';
import { ArrayMaxSize, IsArray, IsBoolean, IsOptional, IsString, MaxLength } from 'class-validator';
import { JwtAuthGuard } from '../auth/jwt-auth.guard.js';
import { BotReplyService } from './bot-reply.service.js';

class LocalBotReplyDto {
  @IsString() @MaxLength(20) botName!: string;
  @IsString() @MaxLength(20) playerName!: string;
  @IsString() @MaxLength(500) message!: string;
  @IsArray() @ArrayMaxSize(10) @IsString({ each: true }) @MaxLength(320, { each: true }) context!: string[];
  @IsBoolean() isSpy!: boolean;
  @IsOptional() @IsString() @MaxLength(160) secretWord?: string;
  @IsOptional() @IsString() @MaxLength(40) category?: string;
}

@UseGuards(JwtAuthGuard)
@Controller('bot')
export class BotReplyController {
  constructor(private readonly botReplies: BotReplyService) {}

  @Post('reply')
  async reply(@Req() request: any, @Body() input: LocalBotReplyDto) {
    return { text: await this.botReplies.reply(request.user.sub, input) };
  }
}
