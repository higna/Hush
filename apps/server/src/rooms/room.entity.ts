import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn, UpdateDateColumn } from 'typeorm';

@Entity('rooms')
export class RoomEntity {
  @PrimaryGeneratedColumn('uuid') id!: string;
  @Index('UQ_hush_rooms_code', { unique: true }) @Column({ length: 8 }) code!: string;
  @Column({ name: 'host_user_id', type: 'uuid', nullable: true }) hostUserId!: string | null;
  @Column({ name: 'host_election_open', type: 'boolean', default: false }) hostElectionOpen!: boolean;
  @Column({ length: 16, default: 'online' }) mode!: 'online' | 'local';
  @Column({ name: 'category_ids', type: 'jsonb', default: () => `'["classic"]'::jsonb` }) categoryIds!: string[];
  @Column({ name: 'spy_count', type: 'smallint', default: 1 }) spyCount!: number;
  @Column({ name: 'bot_count', type: 'smallint', default: 0 }) botCount!: number;
  @Column({ name: 'discussion_duration_seconds', type: 'smallint', default: 300 }) discussionDurationSeconds!: number;
  @Column({ name: 'discussion_ends_at', type: 'timestamptz', nullable: true }) discussionEndsAt!: Date | null;
  @Column({ length: 24, default: 'lobby' }) phase!: string;
  @Column({ name: 'mission_number', type: 'integer', default: 1 }) missionNumber!: number;
  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' }) createdAt!: Date;
  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' }) updatedAt!: Date;
}
