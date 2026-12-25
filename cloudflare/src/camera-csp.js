// Pages that can embed a court camera get a Content-Security-Policy that only
// adds what the three supported stream kinds need: YouTube (nocookie) and the
// Facebook video plugin as frames, and HTTPS HLS playlists/segments for
// hls.js (connect-src/media-src https:, MSE blob:). script-src is 'self' plus the
// Cloudflare Web Analytics beacon, which Cloudflare injects into every HTML page
// of the zone; without it these pages drop out of the visit statistics.
export const CAMERA_PAGE_CSP=[
  "default-src 'self'","script-src 'self' https://static.cloudflareinsights.com","script-src-attr 'none'","object-src 'none'","base-uri 'self'","form-action 'self'",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com","font-src 'self' data: https://fonts.gstatic.com",
  "img-src 'self' data: blob: https:","connect-src 'self' ws: wss: https:","media-src 'self' blob: https:",
  "frame-src https://www.youtube-nocookie.com https://www.facebook.com","worker-src 'self'","manifest-src 'self'"
].join("; ");
