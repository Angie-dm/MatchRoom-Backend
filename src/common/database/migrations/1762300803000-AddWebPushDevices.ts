import type { MigrationInterface, QueryRunner } from 'typeorm';

export class AddWebPushDevices1762300803000 implements MigrationInterface {
  name = 'AddWebPushDevices1762300803000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE push_devices ADD COLUMN IF NOT EXISTS p256dh text`);
    await queryRunner.query(`ALTER TABLE push_devices ADD COLUMN IF NOT EXISTS auth text`);
    await queryRunner.query(`ALTER TABLE push_devices ADD COLUMN IF NOT EXISTS expires_at timestamptz`);
    await queryRunner.query(`ALTER TABLE push_devices ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now()`);
    await queryRunner.query(`ALTER TABLE push_devices DROP CONSTRAINT IF EXISTS chk_push_devices_platform`);
    await queryRunner.query(`ALTER TABLE push_devices ADD CONSTRAINT chk_push_devices_platform CHECK (platform IN ('ios','android','web'))`);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    const rows = await queryRunner.query(`SELECT count(*)::text AS count FROM push_devices WHERE platform = 'web'`) as Array<{ count: string }>;
    if (Number(rows[0]?.count || 0) > 0) throw new Error('Cannot revert while web push subscriptions exist; revoke them first to preserve data.');
    await queryRunner.query(`ALTER TABLE push_devices DROP CONSTRAINT IF EXISTS chk_push_devices_platform`);
    await queryRunner.query(`ALTER TABLE push_devices ADD CONSTRAINT chk_push_devices_platform CHECK (platform IN ('ios','android'))`);
    await queryRunner.query(`ALTER TABLE push_devices DROP COLUMN IF EXISTS updated_at`);
    await queryRunner.query(`ALTER TABLE push_devices DROP COLUMN IF EXISTS expires_at`);
    await queryRunner.query(`ALTER TABLE push_devices DROP COLUMN IF EXISTS auth`);
    await queryRunner.query(`ALTER TABLE push_devices DROP COLUMN IF EXISTS p256dh`);
  }
}
