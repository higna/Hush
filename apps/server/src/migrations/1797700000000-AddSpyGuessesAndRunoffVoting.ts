import { MigrationInterface, QueryRunner } from 'typeorm'

export class AddSpyGuessesAndRunoffVoting1797700000000 implements MigrationInterface {
  name = 'AddSpyGuessesAndRunoffVoting1797700000000'

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "game_rounds" ADD "spy_guess_attempts" smallint NOT NULL DEFAULT 0`)
    await queryRunner.query(`ALTER TABLE "game_rounds" ADD "ballot_number" smallint NOT NULL DEFAULT 1`)
    await queryRunner.query(`ALTER TABLE "game_rounds" ADD "runoff_candidate_ids" jsonb NOT NULL DEFAULT '[]'::jsonb`)
    await queryRunner.query(`ALTER TABLE "game_rounds" ADD "locked_accused_user_ids" jsonb NOT NULL DEFAULT '[]'::jsonb`)
    await queryRunner.query(`ALTER TABLE "round_votes" ADD "ballot_number" smallint NOT NULL DEFAULT 1`)
    await queryRunner.query(`DROP INDEX "UQ_hush_round_voter"`)
    await queryRunner.query(`CREATE UNIQUE INDEX "UQ_hush_round_ballot_voter" ON "round_votes" ("round_id", "ballot_number", "voter_user_id")`)
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX "UQ_hush_round_ballot_voter"`)
    await queryRunner.query(`DELETE FROM "round_votes" WHERE "ballot_number" > 1`)
    await queryRunner.query(`DROP INDEX IF EXISTS "UQ_hush_round_voter"`)
    await queryRunner.query(`ALTER TABLE "round_votes" DROP COLUMN "ballot_number"`)
    await queryRunner.query(`CREATE UNIQUE INDEX "UQ_hush_round_voter" ON "round_votes" ("round_id", "voter_user_id")`)
    await queryRunner.query(`ALTER TABLE "game_rounds" DROP COLUMN "locked_accused_user_ids"`)
    await queryRunner.query(`ALTER TABLE "game_rounds" DROP COLUMN "runoff_candidate_ids"`)
    await queryRunner.query(`ALTER TABLE "game_rounds" DROP COLUMN "ballot_number"`)
    await queryRunner.query(`ALTER TABLE "game_rounds" DROP COLUMN "spy_guess_attempts"`)
  }
}
