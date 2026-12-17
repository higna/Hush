import { Body, Controller, Get, Param, Post, Req, UseGuards } from '@nestjs/common';
import { IsString, IsUUID, MaxLength, MinLength } from 'class-validator';
import { JwtAuthGuard } from '../auth/jwt-auth.guard.js';
import { RoundsService } from './rounds.service.js';
class CastVoteDto { @IsUUID() targetUserId!:string }
class GuessWordDto { @IsString() @MinLength(1) @MaxLength(160) guess!:string }
@UseGuards(JwtAuthGuard) @Controller('rooms/:code')
export class RoundsController {
 constructor(private readonly rounds:RoundsService){}
 @Post('rounds/start') start(@Param('code') code:string,@Req() req:any){return this.rounds.start(code,req.user.sub)}
 @Post('rounds/reveal/continue') continueAfterReveal(@Param('code') code:string,@Req() req:any){return this.rounds.continueAfterReveal(code,req.user.sub)}
 @Get('role') role(@Param('code') code:string,@Req() req:any){return this.rounds.role(code,req.user.sub)}
 @Post('voting/start') startVoting(@Param('code') code:string,@Req() req:any){return this.rounds.startVoting(code,req.user.sub)}
 @Post('spy-guess') guessWord(@Param('code') code:string,@Req() req:any,@Body() input:GuessWordDto){return this.rounds.guessWord(code,req.user.sub,input.guess)}
 @Post('votes') vote(@Param('code') code:string,@Req() req:any,@Body() input:CastVoteDto){return this.rounds.vote(code,req.user.sub,input.targetUserId)}
 @Get('result') result(@Param('code') code:string,@Req() req:any){return this.rounds.result(code,req.user.sub)}
 @Post('rounds/next') next(@Param('code') code:string,@Req() req:any){return this.rounds.next(code,req.user.sub)}
 @Post('rounds/restart') restart(@Param('code') code:string,@Req() req:any){return this.rounds.restart(code,req.user.sub)}
}
