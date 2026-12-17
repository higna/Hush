import { MigrationInterface, QueryRunner } from 'typeorm'

export class AddRoomBots1797800000000 implements MigrationInterface {
  name = 'AddRoomBots1797800000000'

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "rooms" ADD "bot_count" smallint NOT NULL DEFAULT 0`)
    await queryRunner.query(`ALTER TABLE "room_players" ADD "is_bot" boolean NOT NULL DEFAULT false`)
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "room_players" DROP COLUMN "is_bot"`)
    await queryRunner.query(`ALTER TABLE "rooms" DROP COLUMN "bot_count"`)
  }
}
