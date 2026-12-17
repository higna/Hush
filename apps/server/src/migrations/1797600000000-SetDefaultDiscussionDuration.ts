import { MigrationInterface, QueryRunner } from 'typeorm'

export class SetDefaultDiscussionDuration1797600000000 implements MigrationInterface {
  name = 'SetDefaultDiscussionDuration1797600000000'

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "rooms" ALTER COLUMN "discussion_duration_seconds" SET DEFAULT 300`)
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "rooms" ALTER COLUMN "discussion_duration_seconds" SET DEFAULT 60`)
  }
}
