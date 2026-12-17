import { MigrationInterface, QueryRunner } from 'typeorm'

export class EnsureHealthSettings1797500000000 implements MigrationInterface {
  name = 'EnsureHealthSettings1797500000000'

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`CREATE TABLE IF NOT EXISTS "health_settings" (
      "id" smallint NOT NULL,
      "live_refresh_enabled" boolean NOT NULL DEFAULT true,
      "refresh_interval_seconds" integer NOT NULL DEFAULT 600,
      "keep_alive_enabled" boolean,
      CONSTRAINT "PK_hush_health_settings" PRIMARY KEY ("id"),
      CONSTRAINT "CHK_hush_health_settings_singleton" CHECK ("id" = 1)
    )`)
    await queryRunner.query(`ALTER TABLE "health_settings" ADD COLUMN IF NOT EXISTS "keep_alive_enabled" boolean`)
    await queryRunner.query(`INSERT INTO "health_settings" ("id", "live_refresh_enabled", "refresh_interval_seconds", "keep_alive_enabled") VALUES (1, true, 600, NULL) ON CONFLICT ("id") DO NOTHING`)
  }

  async down(): Promise<void> {
    // Keep this reconciliation migration non-destructive when rolled back.
  }
}
