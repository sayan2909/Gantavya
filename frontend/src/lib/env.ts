export const env = {
  apiUrl: import.meta.env.NEXT_PUBLIC_API_URL || import.meta.env.VITE_API_URL || "http://localhost:8000",
  mapStyleUrl: import.meta.env.NEXT_PUBLIC_MAP_STYLE_URL || import.meta.env.VITE_MAP_STYLE_URL || "",
  siteUrl: import.meta.env.NEXT_PUBLIC_SITE_URL || import.meta.env.VITE_SITE_URL || "",
  turnstileSiteKey:
    import.meta.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY || import.meta.env.VITE_TURNSTILE_SITE_KEY || "",
  googleClientId:
    import.meta.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID || import.meta.env.VITE_GOOGLE_CLIENT_ID || "",
};
