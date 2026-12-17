-- Optional live camera / livestream link per court (YouTube, Facebook video or
-- HTTPS HLS .m3u8). Validated and normalized by the Worker before storage
-- (shared/stream-url.js). Additive: existing courts keep NULL = no camera.
ALTER TABLE courts ADD COLUMN stream_url TEXT;
