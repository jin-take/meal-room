/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_CLOUDFRONT_BASE_URL?: string;
  readonly VITE_S3_BASE_URL?: string;
  readonly VITE_API_BASE_URL?: string;
  readonly VITE_FIREBASE_API_KEY?: string;
  readonly VITE_FIREBASE_APP_ID?: string;
  readonly VITE_FIREBASE_AUTH_DOMAIN?: string;
  readonly VITE_FIREBASE_MESSAGING_SENDER_ID?: string;
  readonly VITE_FIREBASE_PROJECT_ID?: string;
}
