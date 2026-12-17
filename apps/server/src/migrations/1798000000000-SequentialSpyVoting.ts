import { MigrationInterface, QueryRunner } from 'typeorm'

export class SequentialSpyVoting1798000000000 implements MigrationInterface {
  name = 'SequentialSpyVoting1798000000000'

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "game_rounds" ADD "accusation_number" smallint NOT NULL DEFAULT 1`)
    await queryRunner.query(`ALTER TABLE "game_rounds" ADD "is_runoff" boolean NOT NULL DEFAULT false`)
    await queryRunner.query(`ALTER TABLE "game_rounds" ADD "had_runoff_tie" boolean NOT NULL DEFAULT false`)
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "game_rounds" DROP COLUMN "is_runoff"`)
    await queryRunner.query(`ALTER TABLE "game_rounds" DROP COLUMN "had_runoff_tie"`)
    await queryRunner.query(`ALTER TABLE "game_rounds" DROP COLUMN "accusation_number"`)
  }
}
