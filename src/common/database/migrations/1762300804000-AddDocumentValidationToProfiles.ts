import type { MigrationInterface, QueryRunner } from 'typeorm';

export class AddDocumentValidationToProfiles1762300804000 implements MigrationInterface {
  name = 'AddDocumentValidationToProfiles1762300804000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE profiles ADD COLUMN IF NOT EXISTS document_validation_status text NOT NULL DEFAULT 'not_validated'`);
    await queryRunner.query(`ALTER TABLE profiles ADD COLUMN IF NOT EXISTS document_validation_expires_on date`);
    await queryRunner.query(`ALTER TABLE profiles DROP CONSTRAINT IF EXISTS chk_profiles_document_validation_status`);
    await queryRunner.query(`ALTER TABLE profiles ADD CONSTRAINT chk_profiles_document_validation_status CHECK (document_validation_status IN ('not_validated','valid'))`);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE profiles DROP CONSTRAINT IF EXISTS chk_profiles_document_validation_status`);
    await queryRunner.query(`ALTER TABLE profiles DROP COLUMN IF EXISTS document_validation_expires_on`);
    await queryRunner.query(`ALTER TABLE profiles DROP COLUMN IF EXISTS document_validation_status`);
  }
}
