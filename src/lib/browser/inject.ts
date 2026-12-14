// Scripts that run inside proxied pages. Kept as plain strings because they are
// served to the page, not bundled with the app.
import { S_PATH, SLUG_RUNTIME } from "./slug";

export const PROXY_PATH = "/api/public/proxy"; // legacy endpoint, kept for old bookmarks
export const AD_HOSTS = [
  "doubleclick.net",
  "googlesyndication.com",
  "adservice.google.com",
  "google-analytics.com",
  "googletagmanager.com",
  "facebook.net",
  "adnxs.com",
  "taboola.com",
  "outbrain.com",
  "scorecardresearch.com",
  "hotjar.com",
  "criteo.com",
  "amazon-adsystem.com",
  "pubmatic.com",
  "rubiconproject.com",
  "openx.net",
  "adsrvr.org",
  "moatads.com",
  "quantserve.com",
  "imasdk.googleapis.com",
  "pagead2.",
  "ads-twitter.com",
  "analytics.tiktok.com",
  "mon.tiktokv.com",
  "mcs.tiktokw",
];

const esc = (s: string) => JSON.stringify(s).replace(/</g, "\\u003c");

/** Markup inserted at the top of every proxied document. */
export function pageInject(target: string, requested: string, block: boolean, lang: string) {
  const adCss = block
    ? `<style>[id^="google_ads"],[class*="adsbygoogle"],iframe[src*="doubleclick"],[id*="taboola"],[class*="outbrain"]{display:none!important}</style>`
    : "";
  return `<base data-cv href="${target.replace(/&/g, "&amp;").replace(/"/g, "&quot;")}">${adCss}<script>(function(){
if(window.__cv)return;window.__cv=1;
${SLUG_RUNTIME}
var T=${esc(target)},REQ=${esc(requested)},B=${block ? 1 : 0},L=${esc(lang)},AD=${JSON.stringify(AD_HOSTS)},PP=${JSON.stringify(S_PATH)},O=location.origin,tu=new URL(T),mir=0;
var nested=false;try{nested=parent!==window&&!!parent.__cv}catch(e){}
var H=history,HP=History.prototype,rawPush=HP.pushState,rawRep=HP.replaceState;
try{rawRep.call(H,H.state,"",O+tu.pathname+tu.search+tu.hash);mir=1}catch(e){}
function cur(){return mir?tu.origin+location.pathname+location.search+location.hash:T}
function ad(u){if(!B)return false;try{var h=new URL(u).hostname+"/";return AD.some(function(a){return h.indexOf(a)>=0})}catch(e){return false}}
function isPx(p){return p===PP||p.indexOf(PP+"/")===0||p.indexOf("/api/public/proxy")===0}
function tgt(u){var a;try{a=new URL(String(u),document.baseURI)}catch(e){return null}
 if(a.protocol!=="http:"&&a.protocol!=="https:")return null;
 if(a.origin===O||a.host===location.host){if(a.origin===O&&isPx(a.pathname))return null;return tu.origin+a.pathname+a.search+a.hash}
 return a.href}
function px(u,sub){return O+PP+"/"+cvEnc({u:u,s:sub?1:0,b:B,l:L,r:cur()})}
function go(u){var t=tgt(u);if(!t)return false;location.href=px(t);return true}
var sent=0;
function post(mode){if(!sent){sent=1;mode="load"}try{window.name="cv:"+cur()}catch(e){}
 var b=document.querySelector("base[data-cv]");if(b&&mir)b.href=cur();
 if(!nested)parent.postMessage({clearview:1,mode:mode,title:document.title,url:cur(),req:REQ},"*")}

// fetch, XHR, Worker and WebSocket all carry target URLs off the query string.
var of=window.fetch;
if(of)window.fetch=function(i,o){try{var isReq=typeof Request!=="undefined"&&i instanceof Request;var t=tgt(isReq?i.url:i);
 if(t){if(ad(t))return Promise.resolve(new Response("",{status:200}));
  var p=px(t,1);o=Object.assign({},o||{},{credentials:"same-origin"});delete o.mode;
  i=isReq?new Request(p,i):p}}catch(e){}
 return of.call(window,i,o)};
var xo=XMLHttpRequest.prototype.open;
XMLHttpRequest.prototype.open=function(m,u){var a=[].slice.call(arguments);try{var t=tgt(u);if(t)a[1]=ad(t)?"data:,":px(t,1)}catch(e){}return xo.apply(this,a)};
try{navigator.sendBeacon=function(){return true}}catch(e){}
var OW=window.Worker;
if(OW){var NW=function(u,o){var t=null;try{t=tgt(u)}catch(e){}return new OW(t?px(t,1):u,o)};NW.prototype=OW.prototype;window.Worker=NW}
var OWS=window.WebSocket;
if(OWS){var CWS=function(u,p){var a;try{a=new URL(String(u),document.baseURI)}catch(e){return new OWS(u,p)}
  if(a.protocol!=="ws:"&&a.protocol!=="wss:")return new OWS(u,p);
  var scheme=location.protocol==="https:"?"wss://":"ws://";
  var w=new OWS(scheme+location.host+"/s/ws/"+cvEnc({u:a.href,b:B,l:L,r:cur()}),p);return w};
 CWS.prototype=OWS.prototype;
 ["CONNECTING","OPEN","CLOSING","CLOSED"].forEach(function(k,n){try{Object.defineProperty(CWS,k,{value:n})}catch(e){}});
 window.WebSocket=CWS}

// document.cookie is stored per site under cv~<domain>~<name> so the engine can relay it.
try{var dcp=Object.getOwnPropertyDescriptor(Document.prototype,"cookie");
 var hm=function(d){return tu.hostname===d||tu.hostname.slice(-d.length-1)==="."+d};
 if(dcp&&dcp.configurable)Object.defineProperty(Document.prototype,"cookie",{configurable:true,
  get:function(){var out=[];(dcp.get.call(this)||"").split(/;\\s*/).forEach(function(c){if(c.indexOf("cv~")!==0)return;var x=c.slice(3),i=x.indexOf("~");if(i>0&&hm(x.slice(0,i)))out.push(x.slice(i+1))});return out.join("; ")},
  set:function(v){var parts=String(v).split(";"),kv=parts[0]||"",eq=kv.indexOf("="),name=(eq<0?"":kv.slice(0,eq)).trim(),val=eq<0?kv.trim():kv.slice(eq+1).trim(),dom=tu.hostname,ex="";
   for(var i=1;i<parts.length;i++){var q=parts[i].indexOf("="),k=(q<0?parts[i]:parts[i].slice(0,q)).trim().toLowerCase(),w=q<0?"":parts[i].slice(q+1).trim();
    if(k==="domain"&&w){w=w.replace(/^\\./,"").toLowerCase();if(hm(w))dom=w}else if((k==="max-age"||k==="expires")&&w)ex+="; "+k+"="+w}
   if(!name||/[~\\s,]/.test(name))return;
   dcp.set.call(this,"cv~"+dom+"~"+name+"="+val+"; Path=/"+ex+(location.protocol==="https:"?"; SameSite=None; Secure":"; SameSite=Lax"))}})}catch(e){}

// window.location is not replaceable, but its navigation methods are.
try{var la=location.assign,lr=location.replace;
 location.assign=function(u){if(!go(u))la.call(location,u)};
 location.replace=function(u){if(!go(u))lr.call(location,u)}}catch(e){}
window.open=function(u){if(u)go(u);return null};

["pushState","replaceState"].forEach(function(k){var f=k==="pushState"?rawPush:rawRep;
 HP[k]=function(s,t,u){if(u!=null){try{var a=new URL(String(u),document.baseURI);if(a.origin===tu.origin||a.origin===O)u=O+a.pathname+a.search+a.hash}catch(e){}}
  var r=f.call(this,s,t,u);if(u!=null)setTimeout(function(){post(k==="pushState"?"push":"replace")},0);return r}});
addEventListener("popstate",function(){setTimeout(function(){post("replace")},0)});

addEventListener("click",function(e){if(e.defaultPrevented||e.button)return;var a=e.target&&e.target.closest&&e.target.closest("a[href]");if(!a)return;
 var h=a.getAttribute("href");if(!h||/^(javascript|mailto|tel|blob|data):/i.test(h))return;
 var t=tgt(a.href);if(!t)return;e.preventDefault();
 if(t.split("#")[0]===cur().split("#")[0]&&t.indexOf("#")>=0){location.hash=t.slice(t.indexOf("#"));return}
 location.href=px(t)});
addEventListener("submit",function(e){if(e.defaultPrevented)return;var f=e.target;if(!f||f.tagName!=="FORM")return;
 var t=tgt(f.getAttribute("action")||cur());if(!t)return;
 if((f.getAttribute("method")||"get").toLowerCase()!=="get"){f.setAttribute("action",px(t));f.removeAttribute("target");return}
 e.preventDefault();var u=new URL(t);u.search="";new FormData(f).forEach(function(v,k){if(typeof v==="string")u.searchParams.append(k,v)});location.href=px(u.href)});
// form.submit() skips the submit event, so it is routed here.
try{var fsub=HTMLFormElement.prototype.submit;HTMLFormElement.prototype.submit=function(){try{var t=tgt(this.getAttribute("action")||cur());if(t){
 if((this.getAttribute("method")||"get").toLowerCase()!=="get"){this.setAttribute("action",px(t));this.removeAttribute("target")}
 else{var u=new URL(t);u.search="";new FormData(this).forEach(function(v,k){if(typeof v==="string")u.searchParams.append(k,v)});location.href=px(u.href);return}}}catch(e){}
 return fsub.call(this)}}catch(e){}

if(window.navigation&&navigation.addEventListener)navigation.addEventListener("navigate",function(e){try{
 if(e.hashChange||e.downloadRequest||e.formData||!e.cancelable||(e.destination&&e.destination.sameDocument))return;
 var t=tgt(e.destination.url);if(!t)return;e.preventDefault();setTimeout(function(){location.href=px(t)},0)}catch(x){}});

function hist(m){var x=/history state object with URL '([^']+)'/i.exec(String(m||""));if(x)go(x[1])}
addEventListener("error",function(e){hist(e.message)});
addEventListener("unhandledrejection",function(e){hist(e.reason&&e.reason.message)});

function fixF(f){var s=f.getAttribute("src");if(!s)return;var t=tgt(s);if(!t)return;f.setAttribute("src",ad(t)?"about:blank":px(t))}
new MutationObserver(function(ms){ms.forEach(function(m){
 if(m.type==="attributes"){if(m.target.tagName==="IFRAME")fixF(m.target);return}
 m.addedNodes.forEach(function(n){if(n.nodeType!==1)return;if(n.tagName==="IFRAME")fixF(n);else if(n.querySelectorAll)n.querySelectorAll("iframe[src]").forEach(fixF)})})
}).observe(document,{subtree:true,childList:true,attributes:true,attributeFilter:["src"]});

addEventListener("load",function(){post("load")});setTimeout(function(){post("load")},800);setTimeout(function(){post("load")},3000);
})();</script>`;
}

/**
 * Service worker (the "page helper"). It controls every proxied document and
 * carries each of its requests through opaque /s/ tokens:
 *  - cross-origin requests are relayed as-is, so pages keep real resource URLs;
 *  - requests that land on this origin (location.origin + "/api", relative
 *    imports from a worker) are mapped back onto the site they belong to;
 *  - documents are fetched with x-cv-sw so the server leaves resource URLs alone.
 */
export const SERVICE_WORKER = `${SLUG_RUNTIME}var PP="/s",AD=${JSON.stringify(AD_HOSTS)},M=new Map(),CK="cv-ctx",FRONTS=[];
self.addEventListener("install",function(){self.skipWaiting()});
self.addEventListener("activate",function(e){e.waitUntil(self.clients.claim())});
self.addEventListener("message",function(e){
 if(e.data&&e.data.type==="CV_FRONTS"&&Array.isArray(e.data.fronts))FRONTS=e.data.fronts.filter(function(x){return typeof x==="string"&&x}).slice(0,4);
});
function tok(p){return p.indexOf(PP+"/")===0?cvDec(p.slice(PP.length+1)):null}
self.addEventListener("fetch",function(e){
 var r=e.request,u;try{u=new URL(r.url)}catch(x){return}
 if(u.protocol!=="http:"&&u.protocol!=="https:")return;
 if(u.origin===location.origin){
  var p=u.pathname;
  if(p.indexOf(PP+"/ws/")===0||p===PP+"/sw.js")return;
  if(tok(p)){if(r.mode==="navigate")e.respondWith(nav(e,r));return}
  if(r.mode==="navigate")return;
  e.respondWith(local(e,r,u));return;
 }
 if(r.mode==="navigate")return;
 if(u.host===location.host){e.respondWith(ctx(e.clientId).then(function(c){return relay(r,c.t?new URL(c.t).origin+u.pathname+u.search:u.href,c)}));return}
 e.respondWith(ctx(e.clientId).then(function(c){return relay(r,u.href,c)}));
});
function remember(id,c){M.set(id,c);if(M.size>300)M.delete(M.keys().next().value);
 caches.open(CK).then(function(k){return k.put(PP+"/__ctx/"+id,new Response(JSON.stringify(c))).then(function(){return k.keys()}).then(function(ks){if(ks.length>200)return Promise.all(ks.slice(0,ks.length-200).map(function(q){return k.delete(q)}))})}).catch(function(){})}
async function ctx(id){
 var c=M.get(id);if(c)return c;
 try{var cl=id&&await self.clients.get(id);if(cl){var d=tok(new URL(cl.url).pathname);if(d){c={t:d.u,b:d.b!==0,l:d.l||""};M.set(id,c);return c}}}catch(x){}
 try{var k=await caches.open(CK),h=await k.match(PP+"/__ctx/"+id);if(h){c=await h.json();M.set(id,c);return c}}catch(x){}
 return {t:"",b:true,l:""};
}
async function nav(e,r){
 var copy=r.clone(),res;
 try{var h=new Headers(r.headers);h.set("x-cv-sw","1");
  var init={method:r.method,headers:h,credentials:"same-origin",redirect:"manual"};
  if(r.method!=="GET"&&r.method!=="HEAD")init.body=await r.arrayBuffer();
  res=await fetch(r.url,init)}catch(x){res=null}
 // Hybrid front switch: if the primary front is unreachable, try a configured
 // alternate Worker with the same opaque token before giving up.
 if((!res||!res.ok)&&FRONTS.length){
  var here=new URL(r.url);
  for(var i=0;i<FRONTS.length;i++){
   try{var alt=new URL(here.pathname+here.search,FRONTS[i]);
    var retry=await fetch(alt.href,{method:r.method,headers:init.headers,credentials:"omit",redirect:"manual"});
    if(retry&&retry.ok){res=retry;break}}catch(x){}
  }
 }
 if(!res)return fetch(copy);
 var t=res.headers.get("x-cv-target"),id=e.resultingClientId;
 if(t&&id)remember(id,{t:t,b:res.headers.get("x-cv-adblock")!=="0",l:res.headers.get("x-cv-lang")||""});
 return res;
}
async function local(e,r,u){
 var c=await ctx(e.clientId),p=u.pathname;
 try{
  if(p.indexOf(PP+"/")===0){var base="";
   try{var d=tok(new URL(r.referrer).pathname);if(d)base=d.u}catch(x){}
   base=base||c.t;if(!base)return fetch(r);
   return relay(r,new URL(p.slice(PP.length+1)+u.search,base).href,c)}
  if(!c.t)return fetch(r);
  return relay(r,new URL(c.t).origin+p+u.search,c);
 }catch(x){return fetch(r)}
}
async function relay(r,url,c){
 if(c.b){try{var hn=new URL(url).hostname+"/";if(AD.some(function(a){return hn.indexOf(a)>=0}))return new Response("",{status:200})}catch(x){}}
 var token=cvEnc({u:url,s:1,b:c.b?1:0,l:c.l||"",r:c.t||"",e:"edge"});
 var init={method:r.method,headers:r.headers,credentials:"same-origin",redirect:"follow"};
 try{if(r.method!=="GET"&&r.method!=="HEAD")init.body=await r.arrayBuffer();return await fetch(PP+"/"+token,init)}catch(x){return Response.error()}
}`;
