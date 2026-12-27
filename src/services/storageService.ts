import {
  AppSettings,
  GlossaryTerm,
  PhraseItem,
  SavedSession,
  TranscriptTurn,
} from '../types';
import { DEFAULT_GLOSSARY_TERMS } from '../data/defaultGlossary';

export const SCHEMA_VERSION = 1;

const STORAGE_KEYS = {
  SCHEMA: 'vozbridge_schema_version',
  SETTINGS: 'vozbridge_settings_v1',
  SESSIONS: 'vozbridge_sessions_v1',
  GLOSSARY: 'vozbridge_glossary_v1',
  CUSTOM_PHRASES: 'vozbridge_custom_phrases_v1',
  PINNED_PHRASES: 'vozbridge_pinned_phrases_v1',
} as const;

export const DEFAULT_SETTINGS: AppSettings = {
  theme: 'dark',
  reducedMotion: false,
  geminiApiKey: '',
  geminiModel: 'gemini-2.5-flash-lite',
  ttsRate: 1.0,
  grandmaTtsRate: 0.85,
  autoSpeak: true,
  autoTranslateOnPause: false,
  echoGuardEnabled: true,
  minConfidence: 0.45,
  grandmaPushToTalk: false,
  englishAccent: 'auto',
  voiceGenderPreference: 'auto',
  preferredVoices: {},
};

export interface BackupPayload {
  schemaVersion: number;
  exportedAt: string;
  app: 'VozBridge';
  settings: Omit<AppSettings, 'geminiApiKey'> & { geminiApiKey?: string };
  sessions: SavedSession[];
  glossary: GlossaryTerm[];
  customPhrases: PhraseItem[];
  pinnedPhraseIds: string[];
}

function safeReadJson<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function safeWriteJson<T>(key: string, value: T): boolean {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

class StorageService {
  constructor() {
    this.ensureSchema();
  }

  private ensureSchema(): void {
    try {
      const current = window.localStorage.getItem(STORAGE_KEYS.SCHEMA);
      if (!current) {
        window.localStorage.setItem(STORAGE_KEYS.SCHEMA, String(SCHEMA_VERSION));
      }
    } catch {
      // Private mode or blocked storage — degrade gracefully in memory
    }
  }

  getSettings(): AppSettings {
    const stored = safeReadJson<Partial<AppSettings>>(STORAGE_KEYS.SETTINGS, {});
    const validModel: AppSettings['geminiModel'] =
      stored.geminiModel === 'gemini-2.5-flash'
        ? 'gemini-2.5-flash'
        : 'gemini-2.5-flash-lite';
    return {
      ...DEFAULT_SETTINGS,
      ...stored,
      geminiModel: validModel,
      preferredVoices: {
        ...DEFAULT_SETTINGS.preferredVoices,
        ...(stored.preferredVoices ?? {}),
      },
    };
  }

  saveSettings(settings: AppSettings): void {
    safeWriteJson(STORAGE_KEYS.SETTINGS, settings);
  }

  getSessions(): SavedSession[] {
    const sessions = safeReadJson<SavedSession[]>(STORAGE_KEYS.SESSIONS, []);
    return Array.isArray(sessions) ? sessions : [];
  }

  saveSessions(sessions: SavedSession[]): void {
    safeWriteJson(STORAGE_KEYS.SESSIONS, sessions);
  }

  upsertSession(session: SavedSession): SavedSession[] {
    const existing = this.getSessions();
    const index = existing.findIndex((s) => s.id === session.id);
    const updated =
      index >= 0
        ? existing.map((s) => (s.id === session.id ? session : s))
        : [session, ...existing];
    this.saveSessions(updated);
    return updated;
  }

  deleteSession(sessionId: string): SavedSession[] {
    const updated = this.getSessions().filter((s) => s.id !== sessionId);
    this.saveSessions(updated);
    return updated;
  }

  togglePinSession(sessionId: string): SavedSession[] {
    const updated = this.getSessions().map((s) =>
      s.id === sessionId ? { ...s, pinned: !s.pinned } : s
    );
    this.saveSessions(updated);
    return updated;
  }

  getGlossary(): GlossaryTerm[] {
    const raw = window.localStorage.getItem(STORAGE_KEYS.GLOSSARY);
    if (!raw) {
      this.saveGlossary(DEFAULT_GLOSSARY_TERMS);
      return DEFAULT_GLOSSARY_TERMS;
    }
    const parsed = safeReadJson<GlossaryTerm[]>(STORAGE_KEYS.GLOSSARY, DEFAULT_GLOSSARY_TERMS);
    return Array.isArray(parsed) ? parsed : DEFAULT_GLOSSARY_TERMS;
  }

  saveGlossary(terms: GlossaryTerm[]): void {
    safeWriteJson(STORAGE_KEYS.GLOSSARY, terms);
  }

  getCustomPhrases(): PhraseItem[] {
    const parsed = safeReadJson<PhraseItem[]>(STORAGE_KEYS.CUSTOM_PHRASES, []);
    return Array.isArray(parsed) ? parsed : [];
  }

  saveCustomPhrases(phrases: PhraseItem[]): void {
    safeWriteJson(STORAGE_KEYS.CUSTOM_PHRASES, phrases);
  }

  getPinnedPhraseIds(): string[] {
    const parsed = safeReadJson<string[]>(STORAGE_KEYS.PINNED_PHRASES, []);
    return Array.isArray(parsed) ? parsed : [];
  }

  savePinnedPhraseIds(ids: string[]): void {
    safeWriteJson(STORAGE_KEYS.PINNED_PHRASES, ids);
  }

  exportBackup(includeApiKey = false): string {
    const settings = this.getSettings();
    const payload: BackupPayload = {
      schemaVersion: SCHEMA_VERSION,
      exportedAt: new Date().toISOString(),
      app: 'VozBridge',
      settings: includeApiKey
        ? settings
        : {
            ...settings,
            geminiApiKey: '',
          },
      sessions: this.getSessions(),
      glossary: this.getGlossary(),
      customPhrases: this.getCustomPhrases(),
      pinnedPhraseIds: this.getPinnedPhraseIds(),
    };
    return JSON.stringify(payload, null, 2);
  }

  importBackup(jsonText: string): { ok: boolean; message: string } {
    try {
      const parsed = JSON.parse(jsonText) as Partial<BackupPayload>;
      if (!parsed || parsed.app !== 'VozBridge' || typeof parsed.schemaVersion !== 'number') {
        return { ok: false, message: 'Invalid backup file format. Expected a VozBridge JSON export.' };
      }

      const currentSettings = this.getSettings();
      if (parsed.settings) {
        this.saveSettings({
          ...DEFAULT_SETTINGS,
          ...currentSettings,
          ...parsed.settings,
          // Keep existing API key if imported backup omitted it
          geminiApiKey: parsed.settings.geminiApiKey || currentSettings.geminiApiKey,
        });
      }
      if (Array.isArray(parsed.sessions)) {
        this.saveSessions(parsed.sessions);
      }
      if (Array.isArray(parsed.glossary)) {
        this.saveGlossary(parsed.glossary);
      }
      if (Array.isArray(parsed.customPhrases)) {
        this.saveCustomPhrases(parsed.customPhrases);
      }
      if (Array.isArray(parsed.pinnedPhraseIds)) {
        this.savePinnedPhraseIds(parsed.pinnedPhraseIds);
      }
      return {
        ok: true,
        message: `Imported ${parsed.sessions?.length ?? 0} sessions and ${parsed.glossary?.length ?? 0} glossary terms.`,
      };
    } catch {
      return { ok: false, message: 'Could not parse JSON backup file.' };
    }
  }

  formatSessionAsText(session: SavedSession): string {
    const lines: string[] = [
      `VozBridge Transcript — ${session.title}`,
      `Corridor: ${session.corridor === 'mexico' ? 'Mexico (en-US ↔ es-MX)' : 'Family Bridge (hi-IN/Chhattisgarhi ↔ en-AU)'}`,
      `Created: ${new Date(session.createdAt).toLocaleString()}`,
      `Turns: ${session.turns.length}`,
      '------------------------------------------------------------',
      '',
    ];

    session.turns.forEach((turn: TranscriptTurn, idx: number) => {
      const time = new Date(turn.timestamp).toLocaleTimeString();
      const speakerLabel =
        turn.speaker === 'en'
          ? turn.corridor === 'mexico'
            ? 'You (EN-US)'
            : 'Family (EN-AU)'
          : turn.corridor === 'mexico'
            ? 'Local (ES-MX)'
            : 'Family (HI-IN)';
      lines.push(`[${idx + 1}] ${time} • ${speakerLabel} (${turn.sourceLocale} → ${turn.targetLocale})`);
      lines.push(`Original:    ${turn.sourceText}`);
      lines.push(`Translation: ${turn.translatedText}`);
      if (turn.culturalNote) {
        lines.push(`Note:        ${turn.culturalNote}`);
      }
      lines.push('');
    });

    lines.push('------------------------------------------------------------');
    lines.push('VozBridge provides AI-assisted real-time translation for everyday communication and is not a certified medical or legal interpreter.');
    return lines.join('\n');
  }

  triggerDownload(filename: string, content: string, mimeType: string): void {
    const blob = new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
}

export const storageService = new StorageService();
