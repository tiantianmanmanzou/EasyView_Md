// i18n-ignore-file
// Standalone environment declarations for esbuild (no vite dependency).

declare module "*.css" {
  const css: string;
  export default css;
}

declare module "*.scss" {
  const css: string;
  export default css;
}

declare module "*.woff2" {
  const src: string;
  export default src;
}

declare module "*.svg" {
  const ReactComponent: React.FunctionComponent<React.SVGAttributes<SVGElement>>;
  export { ReactComponent };
  const src: string;
  export default src;
}

interface ImportMetaEnv {
  readonly DEV: boolean;
  readonly PROD: boolean;
  readonly MODE: string;
  readonly PKG_NAME?: string;
  readonly PKG_VERSION?: string;
  readonly VITE_APP_PORT?: string;
  readonly VITE_APP_BACKEND_V2_GET_URL?: string;
  readonly VITE_APP_BACKEND_V2_POST_URL?: string;
  readonly VITE_APP_LIBRARY_URL?: string;
  readonly VITE_APP_LIBRARY_BACKEND?: string;
  readonly VITE_APP_WS_SERVER_URL?: string;
  readonly VITE_APP_PORTAL_URL?: string;
  readonly VITE_APP_AI_BACKEND?: string;
  readonly VITE_APP_FIREBASE_CONFIG?: string;
  readonly VITE_APP_DEV_DISABLE_LIVE_RELOAD?: string;
  readonly FAST_REFRESH?: string;
  readonly VITE_APP_MATOMO_URL?: string;
  readonly VITE_APP_CDN_MATOMO_TRACKER_URL?: string;
  readonly VITE_APP_MATOMO_SITE_ID?: string;
  readonly VITE_APP_DEBUG_ENABLE_TEXT_CONTAINER_BOUNDING_BOX?: string;
  readonly VITE_APP_DISABLE_SENTRY?: string;
  readonly VITE_APP_COLLAPSE_OVERLAY?: string;
  readonly VITE_APP_ENABLE_ESLINT?: string;
  readonly VITE_APP_ENABLE_TRACKING?: string;
  readonly VITE_APP_PLUS_LP?: string;
  readonly VITE_APP_PLUS_APP?: string;
  readonly VITE_WORKER_ID?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
