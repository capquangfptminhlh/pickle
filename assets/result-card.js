// Result pictures (1080×1350 PNG) drawn in the browser from the public state the
// page already holds: a finished match, or the champion of a division. Only
// team, division, tournament names and scores go into the picture.
(()=>{
  const WIDTH=1080,HEIGHT=1350,PAD=72,INNER=WIDTH-PAD*2;
  const REASONS={walkover:"Thắng không thi đấu",no_show:"Đối thủ vắng mặt",retired:"Đối thủ bỏ cuộc",injury:"Đối thủ chấn thương",disqualified:"Đối thủ bị loại"};
  const DISPLAY='"Barlow Condensed", "Barlow", sans-serif',BODY='"Barlow", sans-serif';
  const display=(size,weight=800)=>"italic "+weight+" "+size+"px "+DISPLAY;
  const body=(size,weight=600)=>weight+" "+size+"px "+BODY;

  // ------------------------------------------------------------ data
  const nfc=s=>String(s??"").normalize("NFC").replace(/\s+/g," ").trim();
  const known=id=>Boolean(id)&&id!=="TBD";
  const finished=m=>Boolean(m)&&["done","completed","walkover"].includes(m.status)&&known(m.a)&&known(m.b)&&m.a!==m.b&&(m.winner===m.a||m.winner===m.b);
  const teamName=(state,id)=>state.teams?.find(t=>t.id===id)?.name||"";
  function date(value){
    const d=value?new Date(value):null;
    return d&&!Number.isNaN(d.getTime())?d.toLocaleDateString("vi-VN",{day:"2-digit",month:"2-digit",year:"numeric",timeZone:"Asia/Ho_Chi_Minh"}):"";
  }
  const stageName=(m,division)=>(m.bracketSlot?"Serie "+(m.bracketSeries==="B"||String(m.bracketSlot).startsWith("B-")?"B":"A")+" · ":"")+(m.stage||division?.name||"Trận đấu");

  function matchData(state,id){
    const m=state?.matches?.find(x=>x.id===id);
    if(!finished(m))return null;
    const division=state.divisions.find(d=>d.id===m.divisionId),tournament=state.tournaments.find(t=>t.id===division?.tournamentId);
    const a=teamName(state,m.a),b=teamName(state,m.b);
    if(!tournament||!a||!b)return null;
    const sets=m.sets||[],reason=m.resultReason?REASONS[m.resultReason]||"Kết quả đặc biệt":sets.length?"":"Kết quả đặc biệt";
    return {kind:"match",tournament:nfc(tournament.name),stage:nfc(stageName(m,division)),division:nfc(division.name),
      teams:[{name:nfc(a),winner:m.winner===m.a,scores:reason?[]:sets.map(s=>s[0])},{name:nfc(b),winner:m.winner===m.b,scores:reason?[]:sets.map(s=>s[1])}],
      reason,date:date(m.completedAt||tournament.startAt),fileStage:nfc(m.stage||division.name)};
  }

  // One entry per division whose series A final has a winner.
  function champions(state,tournamentId){
    const out=[];
    for(const division of (state?.divisions||[]).filter(d=>d.tournamentId===tournamentId)){
      const final=window.PickleBracket?.finalMatch?.(state.matches.filter(m=>m.divisionId===division.id));
      if(!finished(final))continue;
      const tournament=state.tournaments.find(t=>t.id===tournamentId),first=final.winner===final.a;
      const winner=teamName(state,final.winner),loser=teamName(state,first?final.b:final.a);
      if(!tournament||!winner)continue;
      const reason=final.resultReason?REASONS[final.resultReason]||"Kết quả đặc biệt":"";
      const score=reason?"":(final.sets||[]).map(s=>first?s[0]+"–"+s[1]:s[1]+"–"+s[0]).join(", ");
      out.push({kind:"champion",id:division.id,tournament:nfc(tournament.name),division:nfc(division.name),team:nfc(winner),opponent:nfc(loser),score,reason,date:date(final.completedAt||tournament.startAt)});
    }
    return out;
  }

  const slug=s=>String(s).normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().replace(/đ/g,"d").replace(/[^a-z0-9]+/g,"-").replace(/^-|-$/g,"");
  function fileName(data){
    const text=data.kind==="champion"?"pickleup vo dich "+data.division+" "+data.team:"pickleup "+data.fileStage+" "+data.teams[0].name+" vs "+data.teams[1].name;
    return (slug(text).slice(0,120).replace(/-$/,"")||"pickleup-ket-qua")+".png";
  }

  // ------------------------------------------------------------ text
  function wrap(ctx,text,maxWidth){
    const lines=[];let line="";
    for(const word of text.split(" ")){
      const joined=line?line+" "+word:word;
      if(ctx.measureText(joined).width<=maxWidth){line=joined;continue}
      if(line)lines.push(line);
      line="";
      // A single word wider than the box is split by characters.
      for(const char of word){
        if(line&&ctx.measureText(line+char).width>maxWidth){lines.push(line);line=""}
        line+=char;
      }
    }
    if(line)lines.push(line);
    return lines;
  }
  // Largest size (down to min) that fits maxLines; keeps shrinking rather than cutting text.
  function fit(ctx,text,{font,size,min,maxWidth,maxLines}){
    let lines;
    for(;;size-=2){
      ctx.font=font(size);
      lines=wrap(ctx,text,maxWidth);
      if(lines.length<=maxLines||size<=12||(size<=min&&lines.length<=maxLines+1))break;
    }
    return {lines,size,font:font(size),lineHeight:Math.round(size*1.08),height:lines.length*Math.round(size*1.08)};
  }

  // Long names add lines, so the whole column (not only each block) has to fit
  // above the footer: scale every block down together until it does.
  function shrinkToFit(build){
    for(let k=1;;k-=.04){
      const layout=build(k,n=>Math.round(n*k));
      if(layout.fits||k<=.4)return layout;
    }
  }

  // ------------------------------------------------------------ drawing
  function colors(){
    const style=getComputedStyle(document.documentElement),read=(name,fallback)=>style.getPropertyValue(name).trim()||fallback;
    return {bg:read("--dark-surface","#0C1A13"),lime:read("--lime","#C8F135"),limeInk:read("--lime-ink","#1B2A05"),ink:read("--on-dark","#FFFFFF"),muted:read("--on-dark-2","#C9D3CC")};
  }
  async function loadFonts(sample){
    if(!document.fonts?.load)return;
    const text=sample+" VÔ ĐỊCH KẾT QUẢ pickleup.vn 0123456789–";
    await Promise.all([display(60,800),display(60,900),body(32,500),body(32,600),body(32,700)].map(font=>document.fonts.load(font,text).catch(()=>[])));
    await document.fonts.ready;
  }
  const logo=()=>new Promise(resolve=>{
    const image=new Image();
    image.onload=()=>resolve(image);image.onerror=()=>resolve(null);
    image.src="/assets/app-icon-sport-v3.svg";
  });

  async function draw(data){
    const names=data.kind==="match"?data.teams.map(t=>t.name).join(" "):data.team+" "+data.opponent;
    const all=[data.tournament,data.division,data.stage,data.reason,names].filter(Boolean).join(" ");
    await loadFonts(all+" "+all.toLocaleUpperCase("vi"));
    const icon=await logo();
    const canvas=document.createElement("canvas");canvas.width=WIDTH;canvas.height=HEIGHT;
    const ctx=canvas.getContext("2d"),c=colors(),boxes=[];
    ctx.fillStyle=c.bg;ctx.fillRect(0,0,WIDTH,HEIGHT);
    ctx.textBaseline="top";
    // Every piece of text is recorded with the width it was allowed.
    const write=(role,text,x,y,maxWidth,color,align="left")=>{
      ctx.fillStyle=color;ctx.textAlign=align;
      const width=ctx.measureText(text).width;
      boxes.push({role,text,x:align==="center"?x-width/2:align==="right"?x-width:x,y,width,maxWidth,height:parseInt(/(\d+)px/.exec(ctx.font)[1],10)});
      ctx.fillText(text,x,y);
    };
    const block=(role,fitted,x,y,maxWidth,color,align)=>{
      ctx.font=fitted.font;
      fitted.lines.forEach((line,i)=>write(role,line,x,y+i*fitted.lineHeight,maxWidth,color,align));
      return y+fitted.height;
    };
    const rounded=(x,y,w,h,fill,stroke)=>{
      ctx.beginPath();ctx.roundRect?ctx.roundRect(x,y,w,h,32):ctx.rect(x,y,w,h);
      if(fill){ctx.fillStyle=fill;ctx.fill()}
      if(stroke){ctx.strokeStyle=stroke;ctx.lineWidth=3;ctx.stroke()}
    };
    const upper=s=>s.toLocaleUpperCase("vi");
    ctx.fillStyle=c.lime;ctx.fillRect(0,0,WIDTH,16);

    let y=76;
    const fitAt=(size,text,options)=>fit(ctx,text,{...options,size:size(options.size),min:size(options.min)});
    if(data.kind==="match"){
      ctx.font=display(52,800);write("eyebrow","KẾT QUẢ TRẬN ĐẤU",PAD,y,INNER,c.lime);y+=80;
      const bottom=1190,gap=28,width=INNER-80;
      const layout=shrinkToFit((k,size)=>{
        const tournament=fitAt(size,upper(data.tournament),{font:s=>display(s,900),size:80,min:44,maxWidth:INNER,maxLines:3});
        const stage=fitAt(size,data.stage,{font:s=>body(s,600),size:40,min:28,maxWidth:INNER,maxLines:2});
        const names=data.teams.map(team=>fitAt(size,upper(team.name),{font:s=>display(s,800),size:68,min:36,maxWidth:width,maxLines:2}));
        const height=(bottom-y-tournament.height-18-stage.height-40-gap)/2;
        // 190: padding above the name, a clear gap, and the score row below it.
        return {tournament,stage,names,height,fits:height>=Math.max(...names.map(n=>n.height))+190};
      });
      y=block("tournament",layout.tournament,PAD,y,INNER,c.ink)+18;
      y=block("stage",layout.stage,PAD,y,INNER,c.muted)+40;
      const height=layout.height;
      data.teams.forEach((team,i)=>{
        const top=y+i*(height+gap),x=PAD+40,ink=team.winner?c.limeInk:c.ink;
        rounded(PAD,top,INNER,height,team.winner?c.lime:"",team.winner?"":c.muted);
        block("team",layout.names[i],x,top+28,width,ink);
        const lower=top+height-150;
        if(team.scores.length){
          const column=Math.min(170,width/team.scores.length);
          team.scores.forEach((score,n)=>{ctx.font=display(Math.min(128,Math.round(column*.85)),900);write("score",String(score),x+column*n+column/2,lower,column,ink,"center")});
        }else if(team.winner){
          ctx.font=display(46,800);write("eyebrow","THẮNG",x,lower-6,width,ink);
          block("reason",fit(ctx,data.reason,{font:s=>body(s,700),size:44,min:28,maxWidth:width,maxLines:1}),x,lower+56,width,ink);
        }
      });
    }else{
      const layout=shrinkToFit((k,size)=>{
        const division=fitAt(size,upper(data.division),{font:s=>display(s,800),size:64,min:36,maxWidth:INNER,maxLines:2});
        const team=fitAt(size,upper(data.team),{font:s=>display(s,900),size:132,min:56,maxWidth:INNER-96,maxLines:3});
        const tournament=fitAt(size,data.tournament,{font:s=>body(s,700),size:46,min:30,maxWidth:INNER,maxLines:3});
        const score=data.score||data.reason?fitAt(size,"Chung kết: "+(data.score||data.reason),{font:s=>display(s,800),size:54,min:30,maxWidth:INNER,maxLines:2}):null;
        const opponent=data.opponent?fitAt(size,"Gặp "+data.opponent,{font:s=>body(s,500),size:32,min:24,maxWidth:INNER,maxLines:2}):null;
        const card=Math.max(size(280),team.height+size(96));
        const end=y+size(270)+division.height+size(36)+card+size(40)+tournament.height+size(28)+(score?score.height+size(8):0)+(opponent?opponent.height:0);
        return {size,division,team,tournament,score,opponent,card,fits:end<=1206};
      });
      const {size}=layout;
      ctx.font=display(size(220),900);write("eyebrow","VÔ ĐỊCH",WIDTH/2,y,INNER,c.lime,"center");y+=size(270);
      y=block("division",layout.division,WIDTH/2,y,INNER,c.ink,"center")+size(36);
      rounded(PAD,y,INNER,layout.card,c.lime);
      block("team",layout.team,WIDTH/2,y+(layout.card-layout.team.height)/2,INNER-96,c.limeInk,"center");
      y+=layout.card+size(40);
      y=block("tournament",layout.tournament,WIDTH/2,y,INNER,c.ink,"center")+size(28);
      if(layout.score)y=block("score",layout.score,WIDTH/2,y,INNER,c.lime,"center")+size(8);
      if(layout.opponent)block("opponent",layout.opponent,WIDTH/2,y,INNER,c.muted,"center");
    }

    ctx.fillStyle=c.muted;ctx.fillRect(PAD,1226,INNER,2);
    if(icon)ctx.drawImage(icon,PAD,1250,68,68);
    ctx.font=display(48,900);write("brand","pickleup.vn",PAD+(icon?88:0),1260,420,c.ink);
    if(data.date){ctx.font=body(32,600);write("date",data.date,WIDTH-PAD,1268,300,c.muted,"right")}
    return {canvas,boxes};
  }

  // ------------------------------------------------------------ buttons
  async function file(data){
    const {canvas}=await draw(data);
    const blob=await new Promise((resolve,reject)=>canvas.toBlob(b=>b?resolve(b):reject(new Error("IMAGE_FAILED")),"image/png"));
    return new File([blob],fileName(data),{type:"image/png"});
  }
  function canShareFiles(){
    try{return typeof navigator.share==="function"&&Boolean(navigator.canShare?.({files:[new File([""],"a.png",{type:"image/png"})]}))}
    catch{return false}
  }
  function download(image){
    const link=document.createElement("a");
    link.href=URL.createObjectURL(image);link.download=image.name;
    document.body.appendChild(link);link.click();link.remove();
    setTimeout(()=>URL.revokeObjectURL(link.href),30000);
  }
  function actions(data){
    const row=document.createElement("div");row.className="result-actions";
    const status=document.createElement("p");status.className="result-status";status.setAttribute("role","status");
    const add=(label,cls,action,run)=>{
      const button=document.createElement("button");
      button.type="button";button.className="ds-btn "+cls;button.dataset.result=action;button.textContent=label;
      button.addEventListener("click",async()=>{
        button.disabled=true;status.textContent="Đang tạo ảnh…";
        try{await run(await file(data));status.textContent=""}
        catch(e){status.textContent=e?.name==="AbortError"?"":"Chưa tạo được ảnh. Hãy thử lại."}
        finally{button.disabled=false}
      });
      row.appendChild(button);
    };
    add("Tải ảnh kết quả","ds-btn--primary","download",download);
    if(canShareFiles())add("Chia sẻ ảnh","ds-btn--ghost","share",image=>navigator.share({files:[image]}));
    row.appendChild(status);
    return row;
  }
  // Pages re-render on every poll: rebuild only when the result itself changed.
  function mount(container,list,build){
    if(!container)return;
    const key=JSON.stringify(list);
    container.hidden=!list.length;
    if(container.dataset.resultKey===key)return;
    container.dataset.resultKey=key;
    container.replaceChildren(...list.map(build));
  }
  function syncMatch(state,id){
    const data=matchData(state,id);
    mount(document.querySelector("#matchResult"),data?[data]:[],actions);
  }
  function syncChampions(state,tournamentId){
    mount(document.querySelector("#tourChampions"),champions(state,tournamentId),data=>{
      const card=document.createElement("article");card.className="ds-card champion-card";
      const info=document.createElement("div");
      for(const [tag,cls,text] of [["span","ds-eyebrow","Vô địch · "+data.division],["strong","champion-name",data.team]]){
        const el=document.createElement(tag);el.className=cls;el.textContent=text;info.appendChild(el);
      }
      card.append(info,actions(data));
      return card;
    });
  }

  window.PickleResultCard={WIDTH,HEIGHT,matchData,champions,fileName,draw,syncMatch,syncChampions};
})();
