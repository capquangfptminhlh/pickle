// Running score strip under the top bar (home + tournament page). Page scripts call
// PickleTicker.render(state[,{tournamentId}]) after each render. Shows matches that are being
// played or finished in the last 24 hours; hidden when there are none. Decorative (aria-hidden):
// the same scores are in the page content.
(()=>{
  const DAY=24*60*60*1000,MAX=10;
  let signature="";
  const host=()=>document.getElementById("scoreTicker");
  function pick(state,tournamentId,now){
    const divisions=new Set((state.divisions||[]).filter(d=>!tournamentId||d.tournamentId===tournamentId).map(d=>d.id));
    const matches=(state.matches||[]).filter(m=>divisions.has(m.divisionId));
    const live=matches.filter(m=>m.status==="live"&&m.courtState!=="paused");
    const recent=matches.filter(m=>["done","completed"].includes(m.status)&&now-Date.parse(m.completedAt||"")<DAY)
      .sort((a,b)=>Date.parse(b.completedAt)-Date.parse(a.completedAt));
    return [...live,...recent].slice(0,MAX);
  }
  function score(m){
    if(m.status==="live")return [Number(m.current?.[0]||0),Number(m.current?.[1]||0)];
    const sets=m.sets||[];
    if(sets.length===1)return sets[0];
    return sets.length?[sets.filter(s=>s[0]>s[1]).length,sets.filter(s=>s[1]>s[0]).length]:null;
  }
  function el(tag,cls,text){const n=document.createElement(tag);if(cls)n.className=cls;if(text!==undefined)n.textContent=text;return n}
  function render(state,{tournamentId="",now=Date.now()}={}){
    const box=host();
    if(!box||!state)return;
    const team=id=>state.teams?.find(t=>t.id===id)?.name||"Chưa xác định";
    const items=pick(state,tournamentId,now).map(m=>({
      live:m.status==="live",court:state.courts?.find(c=>c.id===m.courtId)?.name||"",a:team(m.a),b:team(m.b),score:score(m)
    })).filter(x=>x.score);
    const next=JSON.stringify(items);
    if(next===signature)return; // unchanged: keep the running animation where it is
    signature=next;
    box.hidden=!items.length;
    if(!items.length){box.replaceChildren();return}
    const half=()=>{
      const group=el("span","ds-ticker__half");
      // Repeat a short list so one half is always wider than a normal screen.
      for(let i=0;i<Math.max(items.length,6);i++){
        const x=items[i%items.length],item=el("span","ds-ticker__item");
        if(x.live)item.append(el("i","ds-ticker__dot"));
        item.append(document.createTextNode((x.live?"":"KẾT THÚC · ")+(x.court?x.court+" · ":"")),el("b","",x.a),el("span","ds-ticker__sc",x.score[0]+" – "+x.score[1]),el("b","",x.b));
        group.append(item);
      }
      return group;
    };
    const track=el("div","ds-ticker__track");
    track.append(half(),half());
    track.style.animationDuration=Math.max(items.length,6)*7+"s";
    box.replaceChildren(track);
  }
  document.addEventListener("visibilitychange",()=>host()?.classList.toggle("is-paused",document.hidden));
  window.PickleTicker={render};
})();
