import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { PrivacySetting } from '../../domain/entities/privacy-setting.entity.js';
import type { PrivacySettingsResponseDto, UpdatePrivacySettingsDto } from '../dto/privacy-settings.dto.js';

@Injectable()
export class PrivacySettingsService {
  constructor(@InjectRepository(PrivacySetting) private readonly settings: Repository<PrivacySetting>) {}

  async get(userId: string): Promise<PrivacySettingsResponseDto> {
    const setting = await this.findOrCreate(userId);
    return this.toResponse(setting);
  }

  async update(userId: string, patch: UpdatePrivacySettingsDto): Promise<PrivacySettingsResponseDto> {
    const setting = await this.findOrCreate(userId);
    Object.assign(setting, patch);
    return this.toResponse(await this.settings.save(setting));
  }

  private async findOrCreate(userId: string): Promise<PrivacySetting> {
    const existing = await this.settings.findOneBy({ userId });
    if (existing) return existing;
    try {
      return await this.settings.save(this.settings.create({ userId }));
    } catch {
      const concurrent = await this.settings.findOneByOrFail({ userId });
      return concurrent;
    }
  }

  private toResponse(setting: PrivacySetting): PrivacySettingsResponseDto {
    return { profileVisibility: setting.profileVisibility, showExactAge: setting.showExactAge, showOccupation: setting.showOccupation, showPhoto: setting.showPhoto, appearInSearch: setting.appearInSearch, showHousingPreferences: setting.showHousingPreferences, showPropertyInterest: setting.showPropertyInterest, updatedAt: setting.updatedAt.toISOString() };
  }
}
