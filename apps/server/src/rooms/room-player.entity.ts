import { Column, Entity, Index, ManyToOne, JoinColumn, PrimaryGeneratedColumn } from 'typeorm';
import { RoomEntity } from './room.entity.js';
import { UserEntity } from '../auth/user.entity.js';

@Entity('room_players')
@Index('UQ_hush_room_players_member', ['roomId', 'userId'], { unique: true })
export class RoomPlayerEntity {
  @PrimaryGeneratedColumn('uuid') id!: string;
  @Column({ name: 'room_id', type: 'uuid' }) roomId!: string;
  @Column({ name: 'user_id', type: 'uuid' }) userId!: string;
  @Column({ type: 'integer', default: 0 }) score!: number;
  @Column({ type: 'boolean', default: true }) online!: boolean;
  @Column({ name: 'is_bot', type: 'boolean', default: false }) isBot!: boolean;
  @Column({ name: 'joined_at', type: 'timestamptz', default: () => 'now()' }) joinedAt!: Date;
  @ManyToOne(() => RoomEntity, { onDelete: 'CASCADE' }) @JoinColumn({ name: 'room_id' }) room!: RoomEntity;
  @ManyToOne(() => UserEntity, { onDelete: 'CASCADE' }) @JoinColumn({ name: 'user_id' }) user!: UserEntity;
}
