import { Injectable, NotFoundException } from '@nestjs/common';
import type { AutomationLevel, Theme, UserSettings } from '@prisma/client';
import type { UpdateSettingsInput } from '@vocab/shared';
import { toPublicUser } from '../auth/auth.service';
import { PrismaService } from '../prisma/prisma.service';

/** Profile, preferences and session management. Every query is scoped to the caller's userId. */
@Injectable()
export class UsersService {
  constructor(private readonly prisma: PrismaService) {}

  async me(userId: string) {
    return toPublicUser(await this.prisma.user.findUniqueOrThrow({ where: { id: userId } }));
  }

  async updateProfile(userId: string, data: { name?: string | null }) {
    return toPublicUser(await this.prisma.user.update({ where: { id: userId }, data }));
  }

  async settings(userId: string) {
    const s = await this.prisma.userSettings.upsert({ where: { userId }, update: {}, create: { userId } });
    return toSettingsDto(s);
  }

  async updateSettings(userId: string, input: UpdateSettingsInput) {
    const { theme, automationLevel, ...rest } = input;
    const data = { ...rest, ...(theme ? { theme: theme.toUpperCase() as Theme } : {}), ...(automationLevel ? { automationLevel: automationLevel.toUpperCase() as AutomationLevel } : {}) };
    const s = await this.prisma.userSettings.upsert({ where: { userId }, update: data, create: { userId, ...data } });
    return toSettingsDto(s);
  }

  async sessions(userId: string, currentSessionId: string) {
    const rows = await this.prisma.session.findMany({
      where: { userId, revokedAt: null, expiresAt: { gt: new Date() } },
      orderBy: { lastUsedAt: 'desc' },
    });
    return rows.map((s) => ({
      id: s.id,
      userAgent: s.userAgent,
      createdAt: s.createdAt.toISOString(),
      lastUsedAt: s.lastUsedAt.toISOString(),
      current: s.id === currentSessionId,
    }));
  }

  async revokeSession(userId: string, sessionId: string) {
    const r = await this.prisma.session.updateMany({ where: { id: sessionId, userId, revokedAt: null }, data: { revokedAt: new Date() } });
    if (r.count === 0) throw new NotFoundException({ code: 'NOT_FOUND', message: 'Session not found' });
  }
}

function toSettingsDto(s: UserSettings) {
  return {
    timezone: s.timezone,
    interfaceLanguage: s.interfaceLanguage,
    learningLanguage: s.learningLanguage,
    explanationLanguage: s.explanationLanguage,
    dailyGoal: s.dailyGoal,
    defaultCategory: s.defaultCategory,
    theme: s.theme.toLowerCase(),
    dailyStudyTime: s.dailyStudyTime,
    quietHoursStart: s.quietHoursStart,
    quietHoursEnd: s.quietHoursEnd,
    notificationsEnabled: s.notificationsEnabled,
    reminderDays: [...s.reminderDays].sort((a, b) => a - b),
    automationLevel: s.automationLevel.toLowerCase() as 'assisted' | 'smart' | 'auto',
    autoSaveConfidence: s.autoSaveConfidence,
  };
}
