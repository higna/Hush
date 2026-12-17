import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';
@Entity('game_rounds')
@Index('UQ_hush_room_mission',['roomId','missionNumber'],{unique:true})
export class GameRoundEntity {
  @PrimaryGeneratedColumn('uuid') id!:string;
  @Column({name:'room_id',type:'uuid'}) roomId!:string;
  @Column({name:'mission_number',type:'integer'}) missionNumber!:number;
  @Column({name:'category_id',length:40}) categoryId!:string;
  @Column({name:'secret_word',length:160}) secretWord!:string;
  @Column({name:'spy_user_ids',type:'jsonb'}) spyUserIds!:string[];
  @Column({name:'revealed_user_ids',type:'jsonb',default:()=>"'[]'::jsonb"}) revealedUserIds!:string[];
  @Column({name:'spy_guess_attempts',type:'smallint',default:0}) spyGuessAttempts!:number;
  @Column({name:'ballot_number',type:'smallint',default:1}) ballotNumber!:number;
  @Column({name:'accusation_number',type:'smallint',default:1}) accusationNumber!:number;
  @Column({name:'is_runoff',type:'boolean',default:false}) isRunoff!:boolean;
  @Column({name:'had_runoff_tie',type:'boolean',default:false}) hadRunoffTie!:boolean;
  @Column({name:'runoff_candidate_ids',type:'jsonb',default:()=>"'[]'::jsonb"}) runoffCandidateIds!:string[];
  @Column({name:'locked_accused_user_ids',type:'jsonb',default:()=>"'[]'::jsonb"}) lockedAccusedUserIds!:string[];
  @Column({length:24,default:'discussion'}) phase!:string;
  @Column({type:'jsonb',nullable:true}) result!:Record<string,unknown>|null;
  @CreateDateColumn({name:'created_at',type:'timestamptz'}) createdAt!:Date;
}
