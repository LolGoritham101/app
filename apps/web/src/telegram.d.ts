export {};

declare global {
  interface ImportMetaEnv {
    readonly VITE_API_URL: string;
    readonly VITE_FIREBASE_API_KEY: string;
    readonly VITE_FIREBASE_AUTH_DOMAIN: string;
    readonly VITE_FIREBASE_DATABASE_URL: string;
    readonly VITE_FIREBASE_PROJECT_ID: string;
    readonly VITE_FIREBASE_APP_ID: string;
  }
  interface Window {
    Telegram?: {
      WebApp?: {
        initData: string;
        ready: () => void;
        expand: () => void;
        HapticFeedback?: { impactOccurred: (style: 'light' | 'medium' | 'heavy') => void };
        colorScheme?: 'light' | 'dark';
        themeParams?: { bg_color?: string; text_color?: string; secondary_bg_color?: string };
      };
    };
  }
}
