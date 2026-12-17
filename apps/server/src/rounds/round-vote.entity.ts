import { Entity, Index, PrimaryGeneratedColumn, Column, CreateDateColumn } from 'typeorm';
@Entity('round_votes')
@Index('UQ_hush_round_ballot_voter',['roundId','ballotNumber','voterUserId'],{unique:true})
export class RoundVoteEntity {
  @PrimaryGeneratedColumn('uuid') id!:string;
  @Column({name:'round_id',type:'uuid'}) roundId!:string;
  @Column({name:'ballot_number',type:'smallint',default:1}) ballotNumber!:number;
  @Column({name:'voter_user_id',type:'uuid'}) voterUserId!:string;
  @Column({name:'target_user_id',type:'uuid'}) targetUserId!:string;
  @CreateDateColumn({name:'created_at',type:'timestamptz'}) createdAt!:Date;
}
