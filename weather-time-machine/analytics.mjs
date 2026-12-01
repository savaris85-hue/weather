import {CLOUDFLARE_WEB_ANALYTICS_TOKEN} from "./analytics-config.mjs";

const BEACON_SRC="https://static.cloudflareinsights.com/beacon.min.js";
const PRODUCTION_HOSTNAME="anagenisis-meteo-v2.onrender.com";
// Cloudflare site tokens are 32 hexadecimal characters (sometimes displayed as UUIDs).
// Do not load any external analytics script for a missing/malformed token.
export function validCloudflareToken(token){
  return typeof token==="string" &&
    /^(?:[0-9a-f]{32}|[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i.test(token);
}
export function configureCloudflareAnalytics(doc,token=CLOUDFLARE_WEB_ANALYTICS_TOKEN){
  // Count visits only on the real V2 domain, never on local preview/test hosts.
  // Do not infer this from browser language or IP: compare the full hostname.
  if(doc?.location?.hostname!==PRODUCTION_HOSTNAME)return false;
  if(!validCloudflareToken(token))return false;
  if(!doc?.body||doc.getElementById("cloudflare-web-analytics"))return false;
  const script=doc.createElement("script");
  script.id="cloudflare-web-analytics";
  script.type="module";
  script.defer=true;
  script.src=BEACON_SRC;
  script.setAttribute("data-cf-beacon",JSON.stringify({token,spa:false}));
  doc.body.appendChild(script);
  return true;
}
if(typeof document!=="undefined")configureCloudflareAnalytics(document);
