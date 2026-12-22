// Pure helpers shared by the public state and the admin stale-match tools.
export const STALE_LIVE_HOURS=6;
const STALE_MS=STALE_LIVE_HOURS*3600000;

// D1 CURRENT_TIMESTAMP is "YYYY-MM-DD HH:MM:SS" in UTC; app columns are ISO.
export function parseDbTime(value){
  if(!value)return NaN;
  const s=String(value).trim();
  return Date.parse(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}(:\d{2})?$/.test(s)?s.replace(" ","T")+"Z":s);
}
export function lastActivityMs(m){
  const times=[m.last_event_at,m.started_at,m.warmup_at,m.created_at].map(parseDbTime).filter(Number.isFinite);
  return times.length?Math.max(...times):NaN;
}
// A match is "stale" only while it still claims to be live and nobody has
// scored on it for STALE_LIVE_HOURS. Unknown activity time is never stale.
export function isStaleLive(m,now=Date.now()){
  if(m.status!=="live")return false;
  const last=lastActivityMs(m);
  return Number.isFinite(last)&&now-last>=STALE_MS;
}
