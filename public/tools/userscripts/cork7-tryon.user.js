// cork7-tryon.user.js — LOCAL VISUAL TRY-ON ONLY.
// Renders any accessory on your rider in a solo run, with no account, no
// purchases and no server writes. Changes live in memory only and reset on
// reload. Use a fresh/offline browser profile if you want zero account state.
//
// Install: Tampermonkey userscript, or Playwright addInitScript({path:...}).
// Use: start a SOLO run, click "OPEN TRY-ON", pick items from any slot.
(() => {
  'use strict';
  const SLOT_LABEL = {
    helmetItem:'Helmet', headItem:'Head / balaclava', jacketItem:'Jacket', pantsItem:'Pants',
    skiItem:'Skis', boardItem:'Snowboard', bindingItem:'Bindings', polesItem:'Poles',
    bootItem:'Boots', gloveItem:'Gloves / mitts', goggleItem:'Goggles', neckItem:'Neck warmer',
    earItem:'Earbuds'
  };
  const IGNORE = new Set(['grab0','grab1','grab2','ride','strapPrint','strapStyle',
                          'riderStyle','skinTone','hairStyle','hairTone','jacket','pants',
                          'helmet','goggles','boots','skis','board']);

  let panel=null, catalog=null, catalogUrl=null, original=null, engine=null;

  function findEngine(){
    const roots=new Set();
    for(const el of document.querySelectorAll('*')){
      for(const k of Object.keys(el)) if(k.startsWith('__reactFiber$')) roots.add(el[k]);
    }
    const seen=new Set(), stack=[...roots];
    const push=f=>{ if(f&&!seen.has(f)){ seen.add(f); stack.push(f); } };
    while(stack.length){
      const f=stack.pop();
      let h=f.memoizedState, j=0;
      while(h&&j++<100){
        const v=h.memoizedState;
        if(v&&typeof v==='object'&&v.current&&typeof v.current==='object'&&
           typeof v.current.setOutfit==='function'&&v.current.outfit){
          return v.current;
        }
        h=h.next;
      }
      push(f.child); push(f.sibling); push(f.return);
    }
    return null;
  }
  async function getCatalog(){
    if(catalog) return catalog;
    if(!catalogUrl){
      const found=performance.getEntriesByType('resource').map(e=>e.name)
        .find(n=>/rider-appearance-[A-Za-z0-9_-]+\.js(?:$|\?)/.test(n))||'';
      const name=/(?:^|\/)chunks\/(rider-appearance-[A-Za-z0-9_-]+\.js)/.exec(found)?.[1]
        || /rider-appearance-[A-Za-z0-9_-]+\.js/.exec(found)?.[0];
      if(!name) return [];
      const abs='https://cork7.com/_next/static/chunks/'+name;
      catalogUrl=(location.hostname!=='cork7.com'&&typeof cvEnc==='function')
        ? location.origin+'/s/'+cvEnc({u:abs,s:1,b:0,l:'',r:'',e:'edge'})
        : abs;
    }
    const m=await import(catalogUrl);
    catalog=[];
    for(const k of Object.keys(m)){
      const v=m[k];
      if(!Array.isArray(v)||!v.length||!v[0]||typeof v[0]!=='object'||!('value' in v[0])) continue;
      catalog.push({export:k, items:v.filter(x=>x&&typeof x.value==='string')
        .map(x=>({value:x.value,name:String(x.name||x.value),rarity:x.rarity||''}))});
    }
    return catalog;
  }
  function matchArray(value){
    return (catalog||[]).find(a=>a.items.some(i=>i.value===value));
  }
  function equip(patch){
    engine=findEngine();
    if(!engine) return false;
    if(!original) original={outfit:{...engine.outfit},accountId:engine.accountId};
    // The game resets outfits to default when logged out; set a local-only
    // marker so the display code accepts the preview. No network is involved
    // in solo mode (engine.mountain is null).
    engine.accountId='__local_tryon__';
    const next={...engine.outfit,...patch};
    Object.keys(next).forEach(k=>{ if(next[k]===undefined) delete next[k]; });
    engine.setOutfit(next);
    engine.emit&&engine.emit();
    return true;
  }
  function reset(){
    if(original){
      engine=findEngine();
      if(engine){ engine.accountId=original.accountId; engine.setOutfit({...original.outfit}); engine.emit&&engine.emit(); }
    }
    original=null;
    build();
  }

  function build(){
    if(!panel) return;
    panel.innerHTML='';
    engine=findEngine();
    if(!engine){
      panel.innerHTML='<b>LOCAL TRY-ON</b><p>Start a SOLO run first (the rider must be loaded).</p>';
      return;
    }
    const head=document.createElement('div'); head.className='tryon-head';
    head.innerHTML='<b>LOCAL TRY-ON</b><small>Preview only · no account · no purchase · resets on reload</small>';
    panel.appendChild(head);

    const mode=document.createElement('label'); mode.className='tryon-row';
    mode.innerHTML='<span>Equipment</span>';
    const ms=document.createElement('select');
    [['skis','Skis'],['snowboard','Snowboard']].forEach(([v,l])=>{
      const o=document.createElement('option'); o.value=v; o.textContent=l;
      if(engine.outfit.ride===v) o.selected=true; ms.appendChild(o);
    });
    ms.onchange=()=>{ if(equip({ride:ms.value})) build(); };
    mode.appendChild(ms); panel.appendChild(mode);

    for(const [key,label] of Object.entries(SLOT_LABEL)){
      if(IGNORE.has(key)||!(key in engine.outfit)) continue;
      const arr=matchArray(engine.outfit[key]);
      if(!arr) continue;
      const row=document.createElement('label'); row.className='tryon-row';
      const span=document.createElement('span'); span.textContent=`${label} (${arr.items.length})`;
      const sel=document.createElement('select');
      const none=document.createElement('option'); none.value=''; none.textContent='— default —'; sel.appendChild(none);
      arr.items.forEach(i=>{
        const o=document.createElement('option'); o.value=i.value;
        o.textContent=`${i.name}${i.rarity?' · '+i.rarity:''}`;
        if(i.value===engine.outfit[key]) o.selected=true;
        sel.appendChild(o);
      });
      sel.onchange=()=>{ if(equip(sel.value?{[key]:sel.value}:{[key]:undefined})) build(); };
      row.appendChild(span); row.appendChild(sel); panel.appendChild(row);
    }
    const foot=document.createElement('div'); foot.className='tryon-foot';
    const rb=document.createElement('button'); rb.textContent='RESET'; rb.onclick=reset;
    const cb=document.createElement('button'); cb.textContent='CLOSE'; cb.onclick=()=>{panel.remove();panel=null;};
    foot.append(rb,cb); panel.appendChild(foot);
  }

  function mount(){
    if(panel) return;
    panel=document.createElement('div'); panel.id='cork7-tryon';
    Object.assign(panel.style,{position:'fixed',right:'12px',bottom:'12px',width:'310px',
      maxHeight:'70vh',overflow:'auto',zIndex:'2147483647',background:'rgba(8,28,36,.94)',
      color:'#f3f5ef',border:'1px solid rgba(247,246,239,.24)',borderRadius:'10px',padding:'12px',
      font:'12px/1.4 "DM Sans",Arial,sans-serif',boxShadow:'0 12px 40px rgba(0,0,0,.45)',backdropFilter:'blur(10px)'});
    document.body.appendChild(panel);
    if(!document.querySelector('#cork7-tryon-style')){
      const style=document.createElement('style'); style.id='cork7-tryon-style';
      style.textContent=`#cork7-tryon .tryon-head b{font-size:12px;letter-spacing:.14em;text-transform:uppercase;color:#f7f6ef}
        #cork7-tryon .tryon-head small{display:block;color:rgba(243,245,239,.6);margin:3px 0 10px;font-size:10px;letter-spacing:.04em}
        #cork7-tryon .tryon-row{display:grid;grid-template-columns:1fr 1fr;gap:7px;align-items:center;margin:5px 0;color:rgba(243,245,239,.86);font-size:11px}
        #cork7-tryon select{width:100%;background:rgba(16,43,53,.9);color:#f3f5ef;border:1px solid rgba(247,246,239,.22);border-radius:6px;padding:5px 6px;font:11px "DM Sans",Arial,sans-serif;outline:none}
        #cork7-tryon select:focus{border-color:#f7f6ef}
        #cork7-tryon .tryon-foot{display:flex;gap:7px;margin-top:12px}
        #cork7-tryon button{flex:1;background:transparent;color:#f7f6ef;border:1px solid rgba(247,246,239,.32);border-radius:6px;padding:7px;cursor:pointer;font:700 10px "DM Sans",Arial,sans-serif;letter-spacing:.12em;text-transform:uppercase;transition:background .16s,color .16s}
        #cork7-tryon button:hover{background:#f7f6ef;color:#102b35}`;
      document.head.appendChild(style);
    }
    getCatalog().catch(()=>{}).then(build);
  }
  function launcher(){
    if(document.querySelector('#cork7-tryon-launch')||!document.body) return;
    const b=document.createElement('button'); b.id='cork7-tryon-launch'; b.textContent='OPEN TRY-ON';
    Object.assign(b.style,{position:'fixed',left:'12px',bottom:'12px',zIndex:'2147483647',
      background:'rgba(8,28,36,.9)',color:'#f7f6ef',border:'1px solid rgba(247,246,239,.28)',borderRadius:'8px',padding:'8px 12px',cursor:'pointer',
      font:'700 10px "DM Sans",Arial,sans-serif',letterSpacing:'.12em',textTransform:'uppercase',backdropFilter:'blur(8px)'});
    b.onclick=mount; document.body.appendChild(b);
  }
  const t=setInterval(launcher,600);
  setTimeout(()=>clearInterval(t),120000);
})();
