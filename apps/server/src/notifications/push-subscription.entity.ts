import { Column, CreateDateColumn, Entity, Index, JoinColumn, ManyToOne, PrimaryGeneratedColumn } from 'typeorm';
import { UserEntity } from '../auth/user.entity.js';

@Entity('push_subscriptions')
@Index('UQ_hush_push_subscriptions_endpoint', ['endpoint'], { unique: true })
@Index('IDX_hush_push_subscriptions_user', ['userId'])
export class PushSubscriptionEntity {
  @PrimaryGeneratedColumn('uuid') id!: string;
  @Column({ name: 'user_id', type: 'uuid' }) userId!: string;
  @Column({ type: 'text' }) endpoint!: string;
  @Column({ name: 'p256dh_key', type: 'text' }) p256dhKey!: string;
  @Column({ name: 'auth_key', type: 'text' }) authKey!: string;
  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' }) createdAt!: Date;
  @ManyToOne(() => UserEntity, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'user_id' }) user!: UserEntity;
}
