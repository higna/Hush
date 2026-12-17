import { Body, Controller, Delete, Get, Param, Patch, Post, Put, Req, UseGuards } from '@nestjs/common';
import { ArrayMaxSize, ArrayMinSize, IsArray, IsEmail, IsIn, IsInt, IsOptional, IsString, Max, Min, MaxLength, MinLength } from 'class-validator';
import { JwtAuthGuard } from '../auth/jwt-auth.guard.js';
import { RoomsService } from './rooms.service.js';

class JoinRoomDto { @IsString() code!: string }
class HostVoteDto { @IsString() candidateId!: string }
class CreateRoomDto { @IsOptional() @IsIn(['online', 'local']) mode?: 'online' | 'local' }
class UpdateLocalPlayerDto { @IsString() @MinLength(1) @MaxLength(20) displayName!: string }
class AddOnlinePlayerDto { @IsEmail() @MaxLength(320) email!: string }
class RoomSettingsDto {
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(10) @IsString({ each: true }) categoryIds!: string[]
  @IsInt() @Min(1) @Max(10) spyCount!: number
  @IsOptional() @IsInt() @Min(0) @Max(13) botCount?: number
  @IsInt() @Min(5) @Max(600) discussionDurationSeconds!: number
}

@UseGuards(JwtAuthGuard)
@Controller('rooms')
export class RoomsController {
  constructor(private readonly rooms: RoomsService) {}
  @Post() create(@Body() input: CreateRoomDto | undefined, @Req() request: any) { return this.rooms.create({ id: request.user.sub } as any, input?.mode); }
  @Post('join') join(@Body() input: JoinRoomDto, @Req() request: any) { return this.rooms.join(input.code, { id: request.user.sub } as any); }
  @Get(':code') get(@Param('code') code: string, @Req() request: any) { return this.rooms.getByCode(code, request.user.sub); }
  @Post(':code/players') addPlayerByEmail(@Param('code') code: string, @Body() input: AddOnlinePlayerDto, @Req() request: any) { return this.rooms.addPlayerByEmail(code, request.user.sub, input.email); }
  @Patch(':code/players/:playerId') renamePlayer(@Param('code') code: string, @Param('playerId') playerId: string, @Body() input: UpdateLocalPlayerDto, @Req() request: any) { return this.rooms.renameLocalPlayer(code, request.user.sub, playerId, input.displayName); }
  @Delete(':code/players/:playerId') removePlayer(@Param('code') code: string, @Param('playerId') playerId: string, @Req() request: any) { return this.rooms.removeLocalPlayer(code, request.user.sub, playerId); }
  @Put(':code/settings') updateSettings(@Param('code') code: string, @Body() input: RoomSettingsDto, @Req() request: any) { return this.rooms.updateSettings(code, request.user.sub, input.categoryIds, input.spyCount, input.discussionDurationSeconds, input.botCount); }
  @Post(':code/leave') leave(@Param('code') code: string, @Req() request: any) { return this.rooms.leave(code, request.user.sub); }
  @Get(':code/election/candidates') electionCandidates(@Param('code') code: string, @Req() request: any) { return this.rooms.electionCandidates(code, request.user.sub); }
  @Post(':code/election/vote') voteHost(@Param('code') code: string, @Body() input: HostVoteDto, @Req() request: any) { return this.rooms.voteHost(code, request.user.sub, input.candidateId); }
}
