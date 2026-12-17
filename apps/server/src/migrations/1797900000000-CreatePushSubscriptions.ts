import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreatePushSubscriptions1797900000000 implements MigrationInterface {
  name = 'CreatePushSubscriptions1797900000000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`CREATE TABLE "push_subscriptions" (
      "id" uuid NOT NULL DEFAULT gen_random_uuid(),
      "user_id" uuid NOT NULL,
      "endpoint" text NOT NULL,
      "p256dh_key" text NOT NULL,
      "auth_key" text NOT NULL,
      "created_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
      CONSTRAINT "PK_hush_push_subscriptions" PRIMARY KEY ("id"),
      CONSTRAINT "FK_hush_push_subscriptions_user" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE
    )`);
    await queryRunner.query(`CREATE UNIQUE INDEX "UQ_hush_push_subscriptions_endpoint" ON "push_subscriptions" ("endpoint")`);
    await queryRunner.query(`CREATE INDEX "IDX_hush_push_subscriptions_user" ON "push_subscriptions" ("user_id")`);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE "push_subscriptions"`);
  }
}
