export type CorridorId = 'mexico' | 'family';

export type AppMode = 'face_to_face' | 'phone_call';

export type ScenarioMode = 'one_to_one' | 'group' | 'market' | 'party';

export type GroupSpeakerId = 'S1' | 'S2' | 'S3' | 'S4' | 'S5' | 'Me' | (string & {});

export type MexicoTone = 'casual' | 'formal' | 'direct';
export type MexicoSubMode = 'headset' | 'split' | 'phrasebook';

export type FamilyDialect = 'hindi' | 'hindi_chhattisgarhi';
export type FamilyRole = 'grandma' | 'kid';
export type FamilySubMode = 'live' | 'call_helper';

export type AppSection = 'interpret' | 'vault' | 'glossary' | 'settings';

export type DirectionMode = 'auto' | 'en_to_local' | 'local_to_en';

export type SpeakerSide = 'en' | 'local';

export type EnglishLocale = 'en-US' | 'en-IN' | 'en-GB' | 'en-AU';

export type EnglishAccent = 'auto' | EnglishLocale;

export type LocaleCode = 'en-US' | 'en-IN' | 'en-GB' | 'en-AU' | 'es-MX' | 'hi-IN';

export type PipelineStatus =
  | 'idle'
  | 'listening'
  | 'translating'
  | 'speaking'
  | 'echo_guard'
  | 'paused'
  | 'error';

export type ThemeMode = 'dark' | 'light';

export type GeminiModelId = 'gemini-3.5-flash-lite' | 'gemini-4-hydrogen';

export type VoiceGender = 'male' | 'female' | 'unknown';

export type VoiceGenderPreference = 'auto' | 'male' | 'female';

export type TranslationAdapterId = 'gemini' | 'free_api' | 'phrasebook' | 'fallback';

export interface TranscriptTurn {
  id: string;
  timestamp: number;
  corridor: CorridorId;
  speaker: SpeakerSide;
  sourceLocale: LocaleCode;
  targetLocale: LocaleCode;
  sourceText: string;
  translatedText: string;
  adapter: TranslationAdapterId;
  latencyMs: number;
  tone?: MexicoTone;
  dialect?: FamilyDialect;
  role?: FamilyRole;
  kidEmoji?: string;
  culturalNote?: string;
  confidence?: number;
  detectedVoiceGender?: VoiceGender;
  spokenVoiceGender?: VoiceGender;
  spokenVoiceName?: string;
  spokenRate?: number;
  groupSpeaker?: GroupSpeakerId;
  speakerLabel?: string;
  overlap?: boolean;
  unclear?: boolean;
}

export interface SavedSession {
  id: string;
  title: string;
  corridor: CorridorId;
  createdAt: number;
  updatedAt: number;
  pinned: boolean;
  turns: TranscriptTurn[];
}

export interface GlossaryTerm {
  id: string;
  term: string;
  corridor: CorridorId | 'all';
  category: 'family' | 'medical' | 'place' | 'name' | 'other';
  notes: string;
  enabled: boolean;
}

export interface PhraseItem {
  id: string;
  corridor: CorridorId;
  category: string;
  en: string;
  local: string;
  localAlt?: string; // e.g., Chhattisgarhi warm phrasing or Formal Spanish
  pronunciation?: string;
  emoji?: string;
  kidFriendlyEn?: string;
  isCustom?: boolean;
  pinned?: boolean;
}

export interface AppSettings {
  theme: ThemeMode;
  reducedMotion: boolean;
  geminiApiKey: string;
  geminiModel: GeminiModelId;
  ttsRate: number; // 0.80 - 1.30
  grandmaTtsRate: number; // default 0.85
  autoSpeak: boolean;
  autoTranslateOnPause: boolean; // default false — explicit Listen First → Translate When Asked
  echoGuardEnabled: boolean;
  minConfidence: number; // 0.0 - 0.9
  grandmaPushToTalk: boolean; // false = continuous, true = push-to-talk
  englishAccent: EnglishAccent;
  voiceGenderPreference: VoiceGenderPreference;
  preferredVoices: Partial<Record<LocaleCode, string>>;
}

export interface TranslationRequest {
  text: string;
  corridor: CorridorId;
  sourceLocale: LocaleCode;
  targetLocale: LocaleCode;
  rollingContext: Array<{ speaker: SpeakerSide; source: string; translated: string }>;
  glossaryTerms: GlossaryTerm[];
  mexicoTone: MexicoTone;
  familyDialect: FamilyDialect;
  familyRole: FamilyRole;
  autoDetectDirection: boolean;
  englishAccent?: EnglishAccent;
  resolvedEnglishLocale?: EnglishLocale;
}

export interface TranslationResult {
  translatedText: string;
  detectedSourceLocale: LocaleCode;
  resolvedTargetLocale: LocaleCode;
  speaker: SpeakerSide;
  adapter: TranslationAdapterId;
  latencyMs: number;
  kidEmoji?: string;
  culturalNote?: string;
  fallbackReason?: string;
}

export interface DiagnosticsSnapshot {
  sttSupported: boolean;
  sttLocale: LocaleCode;
  sttRestartCount: number;
  lastLatencyMs: number | null;
  lastAdapter: TranslationAdapterId | null;
  ttsVoiceCount: number;
  audioUnlocked: boolean;
  online: boolean;
  micPermission: 'granted' | 'denied' | 'prompt' | 'unknown';
}

export interface AudioTranslationResult {
  transcript: string;
  translatedText: string;
  suggestedReplies: string[];
  detectedVoiceGender?: VoiceGender;
  latencyMs: number;
  fileName: string;
}

export interface DisplayCardPayload {
  primaryText: string;
  secondaryText?: string;
  locale: LocaleCode;
  speaker: SpeakerSide;
  emoji?: string;
  label?: string;
}

export type NoticeKind =
  | 'embedded_preview'
  | 'offline'
  | 'permission_denied'
  | 'network'
  | 'unsupported'
  | 'audio_capture'
  | 'api_fallback'
  | 'api_error'
  | 'missing_key';

export interface AppNotice {
  kind: NoticeKind;
  title: string;
  message: string;
  hint?: string;
}

