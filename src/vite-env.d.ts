/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_FORMANGLE_MODE?: 'demo' | 'production';
  readonly VITE_SUPABASE_PROJECT_REF?: string;
  readonly VITE_SUPABASE_URL?: string;
  readonly VITE_SUPABASE_PUBLISHABLE_KEY?: string;
  /** 'true' shows the guest reminders (see src/tables/features.ts). */
  readonly VITE_TABLES_REMINDERS?: string;
  /** '1' in the iOS app build (scripts/build-native.mjs, src/lib/native.ts). */
  readonly VITE_NATIVE?: string;
  /** Public address of the web app; shared links are built from it when set (the iOS app). */
  readonly VITE_PUBLIC_APP_URL?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
