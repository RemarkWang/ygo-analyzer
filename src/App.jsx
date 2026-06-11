import { useState, useMemo, useCallback, useRef } from "react";

/* ── CSV Parser for the actual data format ── */
function parseRealCSV(text) {
  // Handle quoted fields with newlines
  const rows = [];
  let cur = [], field = "", inQ = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (ch === '"') {
      if (inQ && i + 1 < text.length && text[i + 1] === '"') { field += '"'; i++; }
      else inQ = !inQ;
    } else if (ch === ',' && !inQ) { cur.push(field); field = ""; }
    else if ((ch === '\n' || ch === '\r') && !inQ) {
      if (ch === '\r' && i + 1 < text.length && text[i + 1] === '\n') i++;
      cur.push(field); field = "";
      if (cur.length > 1) rows.push(cur);
      cur = [];
    } else field += ch;
  }
  cur.push(field);
  if (cur.length > 1) rows.push(cur);

  if (rows.length < 2) return [];
  const hdrs = rows[0].map(h => h.replace(/^\uFEFF/, '').trim());
  const get = (row, name) => { const i = hdrs.indexOf(name); return i >= 0 && i < row.length ? row[i].trim() : ""; };

  return rows.slice(1).map(row => {
    const splitHand = (s) => s ? s.split("|").map(c => c.trim()).filter(c => c && c !== "") : [];
    const splitDeck = (s) => s ? s.split("|").map(c => c.trim()).filter(c => c && c !== "") : [];

    return {
      matchId: get(row, "match_id"),
      playedAt: get(row, "played_at"),
      p0name: get(row, "player0_name"),
      p1name: get(row, "player1_name"),
      p0deck: get(row, "player0_deck_name"),
      p1deck: get(row, "player1_deck_name"),
      p0first: get(row, "player0_is_first") === "True",
      p1first: get(row, "player1_is_first") === "True",
      p0hand: splitHand(get(row, "player0_opening_hand")),
      p1hand: splitHand(get(row, "player1_opening_hand")),
      p0main: splitDeck(get(row, "player0_main_cards")),
      p1main: splitDeck(get(row, "player1_main_cards")),
      p0mainCount: parseInt(get(row, "player0_main_count")) || 0,
      p1mainCount: parseInt(get(row, "player1_main_count")) || 0,
      winner: get(row, "winner"),
      winReason: get(row, "win_reason"),
      finalLp0: get(row, "final_lp_p0"),
      finalLp1: get(row, "final_lp_p1"),
    };
  });
}

/* ── Normalize matches to my/op perspective ── */
function normalizeMatches(raw, myPlayerNames) {
  const nameSet = new Set(myPlayerNames.map(n => n.trim()).filter(Boolean));
  return raw.map(r => {
    // Determine which side is "me"
    let mySide = null;
    if (nameSet.size > 0) {
      if (nameSet.has(r.p0name)) mySide = 0;
      else if (nameSet.has(r.p1name)) mySide = 1;
      else return null; // skip if neither is me
    } else {
      mySide = 0; // default to p0
    }

    const my = mySide === 0;
    const myName = my ? r.p0name : r.p1name;
    const opName = my ? r.p1name : r.p0name;
    const myDeck = my ? r.p0deck : r.p1deck;
    const opDeck = my ? r.p1deck : r.p0deck;
    const myFirst = my ? r.p0first : r.p1first;
    const myHand = my ? r.p0hand : r.p1hand;
    const opHand = my ? r.p1hand : r.p0hand;
    const myMain = my ? r.p0main : r.p1main;
    const opMain = my ? r.p1main : r.p0main;
    const myMainCount = my ? r.p0mainCount : r.p1mainCount;

    let result = "平";
    if (r.winner === myName) result = "胜";
    else if (r.winner && r.winner !== myName) result = "负";

    return {
      matchId: r.matchId,
      playedAt: r.playedAt,
      myName, opName, myDeck, opDeck,
      turn: myFirst ? "先" : "后",
      result,
      myHand, opHand, myMain, opMain, myMainCount,
      winner: r.winner,
    };
  }).filter(Boolean);
}

/* ── Card type guess ── */
const HT=["鸟G","灰流丽","增殖的G","增殖G","锁鸟","小丑与锁鸟","屋敷童","PSY","DD乌鸦","幽鬼兔","浮幽樱","茸茸","长尾山雀","欢聚友伴","抖抖海月","增殖的栗子","颉颃胜负","伍世坏净心"];
const SP=["融合","柜","天底","气炎","落圣","超融合","三战","速攻","场地","同调超车","黄金","一滴","羽毛","墓穴","劝请","事前准备","降临","神镜","大祓","红莲之指名","蒂迈欧","魔力统辖","金满","日全食","妖精传姬的故事","杀手级调整曲同调","天玑","月光融合","月光舞蹈","魔术师之杖","点唱机酒吧"];
const TR=["泡影","遮蒙","宣告","通告","神之","虚无","障壁","脱出","断罪","指名者","红色重启","神之密告","神之警告"];
function guessType(name){
  if(name.startsWith("(ID:"))return"unknown";
  if(HT.some(h=>name.includes(h)))return"handtrap";
  if(TR.some(k=>name.includes(k)))return"trap";
  if(SP.some(k=>name.includes(k)))return"spell";
  return"monster";
}
const TC={
  monster:{bg:"#3b2a1a",border:"#c4873b",text:"#f5d9a8"},
  spell:{bg:"#1a2e2a",border:"#2d9e6e",text:"#a8f5d0"},
  trap:{bg:"#2a1a2e",border:"#9e2d7a",text:"#f0a8f5"},
  handtrap:{bg:"#1a1a2e",border:"#5b7fbf",text:"#a8c8f5"},
  unknown:{bg:"#1a1a1a",border:"#555",text:"#999"},
};
function CardChip({name,small}){
  const c=TC[guessType(name)];
  const display = name.length > 15 ? name.slice(0,14)+"…" : name;
  return<span title={name} style={{display:"inline-block",padding:small?"2px 6px":"3px 10px",margin:"2px",borderRadius:"6px",fontSize:small?"11px":"13px",fontWeight:600,background:c.bg,border:`1.5px solid ${c.border}`,color:c.text,whiteSpace:"nowrap",maxWidth:"200px",overflow:"hidden",textOverflow:"ellipsis"}}>{display}</span>;
}

/* ── Analysis engine ── */
function analyzeCards(matches, side) {
  if (!matches.length) return { cards:[], total:0, wins:0, draws:0, losses:0, wr:0 };
  const w=matches.filter(m=>m.result==="胜").length;
  const d=matches.filter(m=>m.result==="平").length;
  const l=matches.filter(m=>m.result==="负").length;
  const total=matches.length;
  const wr=(w+d*0.5)/total;

  const allCards=new Set();
  matches.forEach(m=>{
    const hand=side==="my"?m.myHand:m.opHand;
    hand.forEach(c=>allCards.add(c));
  });

  const cards=[...allCards].filter(c=>!c.startsWith("(ID:")).map(card=>{
    let hW=0,hD=0,hL=0,hT=0,nhW=0,nhD=0,nhL=0,nhT=0;
    // Also track: in deck stats
    let inDeckCount=0, deckAppearances=0;
    for(const m of matches){
      const hand=side==="my"?m.myHand:m.opHand;
      const main=side==="my"?m.myMain:m.opMain;
      const res=m.result;
      const inHand=hand.includes(card);
      // Count in deck
      const deckCount=main.filter(c=>c===card).length;
      if(deckCount>0){ inDeckCount+=deckCount; deckAppearances++; }

      if(inHand){hT++;if(res==="胜")hW++;else if(res==="平")hD++;else hL++;}
      else{nhT++;if(res==="胜")nhW++;else if(res==="平")nhD++;else nhL++;}
    }
    const handWR=hT>0?(hW+hD*0.5)/hT:null;
    const noHandWR=nhT>0?(nhW+nhD*0.5)/nhT:null;
    const handDelta=handWR!==null&&noHandWR!==null?handWR-noHandWR:null;
    const drawRate=hT/total;
    const avgInDeck=deckAppearances>0?inDeckCount/deckAppearances:0;

    return { card, hW,hD,hL,hT, nhT, handWR, noHandWR, handDelta, drawRate, avgInDeck, deckAppearances };
  });

  return { cards: cards.sort((a,b)=>(b.handDelta??-999)-(a.handDelta??-999)), total, wins:w, draws:d, losses:l, wr };
}

function analyzeHandCombos(matches, minOcc=2) {
  const allCards=[...new Set(matches.flatMap(m=>m.myHand))].filter(c=>!c.startsWith("(ID:"));
  const combos=[];
  for(let i=0;i<allCards.length;i++)for(let j=i+1;j<allCards.length;j++){
    let cW=0,cD=0,cL=0,cT=0;
    for(const m of matches){
      if(m.myHand.includes(allCards[i])&&m.myHand.includes(allCards[j])){
        cT++;const res=m.result;if(res==="胜")cW++;else if(res==="平")cD++;else cL++;
      }
    }
    if(cT>=minOcc)combos.push({a:allCards[i],b:allCards[j],cW,cD,cL,cT,wr:(cW+cD*0.5)/cT});
  }
  combos.sort((a,b)=>b.wr-a.wr);
  return combos.slice(0,25);
}

function analyzeTurn(matches){
  const calc=(arr)=>{const w=arr.filter(m=>m.result==="胜").length;const d=arr.filter(m=>m.result==="平").length;return{total:arr.length,w,d,l:arr.length-w-d,wr:arr.length>0?(w+d*0.5)/arr.length:0};};
  return{first:calc(matches.filter(m=>m.turn==="先")),second:calc(matches.filter(m=>m.turn==="后"))};
}

function buildMatchupMatrix(matches){
  const myDecks=[...new Set(matches.map(m=>m.myDeck))].filter(Boolean);
  const opDecks=[...new Set(matches.map(m=>m.opDeck))].filter(Boolean);
  const matrix={};
  for(const md of myDecks){matrix[md]={};for(const od of opDecks){
    const ms=matches.filter(m=>m.myDeck===md&&m.opDeck===od);
    if(!ms.length){matrix[md][od]=null;continue;}
    const w=ms.filter(m=>m.result==="胜").length;const d=ms.filter(m=>m.result==="平").length;
    matrix[md][od]={total:ms.length,w,d,l:ms.length-w-d,wr:(w+d*0.5)/ms.length};
  }}
  return{myDecks,opDecks,matrix};
}

/* ── Unresolved ID stats ── */
function countUnresolved(matches) {
  let total = 0, unresolved = 0;
  matches.forEach(m => {
    m.myHand.forEach(c => { total++; if(c.startsWith("(ID:")) unresolved++; });
    m.opHand.forEach(c => { total++; if(c.startsWith("(ID:")) unresolved++; });
  });
  return { total, unresolved, pct: total > 0 ? (unresolved/total*100).toFixed(1) : "0" };
}

const TABS=["import","overview","card_value","combos","matchup","data"];
const TAB_LABELS={import:"📥 导入",overview:"📊 总览",card_value:"🃏 卡价值",combos:"🔗 组合",matchup:"⚔️ 对局",data:"📋 数据"};

export default function App(){
  const[csvText,setCsvText]=useState("");
  const[rawMatches,setRawMatches]=useState([]);
  const[myNames,setMyNames]=useState("");
  const[tab,setTab]=useState("import");
  const[filterMyDeck,setFilterMyDeck]=useState("");
  const[filterOpDeck,setFilterOpDeck]=useState("");
  const[sortKey,setSortKey]=useState("handDelta");
  const[sortDir,setSortDir]=useState("desc");
  const fileRef=useRef();

  // Normalize
  const matches=useMemo(()=>normalizeMatches(rawMatches,myNames.split(/[,，、\n]/).filter(Boolean)),[rawMatches,myNames]);
  const filtered=useMemo(()=>matches.filter(m=>{
    if(filterMyDeck&&m.myDeck!==filterMyDeck)return false;
    if(filterOpDeck&&m.opDeck!==filterOpDeck)return false;
    return true;
  }),[matches,filterMyDeck,filterOpDeck]);

  const myDecks=useMemo(()=>[...new Set(matches.map(m=>m.myDeck))].filter(Boolean),[matches]);
  const opDecks=useMemo(()=>[...new Set(matches.map(m=>m.opDeck))].filter(Boolean),[matches]);
  const allPlayerNames=useMemo(()=>[...new Set(rawMatches.flatMap(r=>[r.p0name,r.p1name]))].filter(Boolean),[rawMatches]);

  const doImport=useCallback(()=>{
    const parsed=parseRealCSV(csvText);
    if(!parsed.length){alert("未解析到有效数据");return;}
    setRawMatches(prev=>[...prev,...parsed]);
    setTab("overview");
    setCsvText("");
  },[csvText]);

  const handleFile=useCallback((e)=>{
    const file=e.target.files[0];if(!file)return;
    const reader=new FileReader();
    reader.onload=(ev)=>setCsvText(ev.target.result);
    reader.readAsText(file);
    e.target.value="";
  },[]);

  const myAnalysis=useMemo(()=>analyzeCards(filtered,"my"),[filtered]);
  const opAnalysis=useMemo(()=>analyzeCards(filtered,"op"),[filtered]);
  const combos=useMemo(()=>analyzeHandCombos(filtered),[filtered]);
  const turnStats=useMemo(()=>analyzeTurn(filtered),[filtered]);
  const matchupData=useMemo(()=>buildMatchupMatrix(matches),[matches]);
  const unresolvedStats=useMemo(()=>countUnresolved(matches),[matches]);

  const sortedCards=(analysis)=>{
    if(!analysis.cards.length)return[];
    return[...analysis.cards].sort((a,b)=>{
      const av=a[sortKey]??-999,bv=b[sortKey]??-999;
      return sortDir==="desc"?bv-av:av-bv;
    });
  };
  const toggleSort=(key)=>{if(sortKey===key)setSortDir(d=>d==="desc"?"asc":"desc");else{setSortKey(key);setSortDir("desc");}};

  const pct=(v)=>v!==null?(v*100).toFixed(1)+"%":"—";
  const delta=(v)=>v!==null?(v>0?"+":"")+(v*100).toFixed(1)+"%":"—";
  const deltaColor=(v)=>v!==null?(v>0.02?"#4ade80":v<-0.02?"#f87171":"#888"):"#555";
  const SortArrow=({k})=>sortKey===k?(sortDir==="desc"?" ▼":" ▲"):"";

  const S={
    card:{background:"rgba(255,255,255,0.03)",borderRadius:"12px",border:"1px solid rgba(255,255,255,0.07)",padding:"16px",marginBottom:"12px"},
    input:{width:"100%",background:"rgba(0,0,0,0.5)",border:"1px solid rgba(255,255,255,0.12)",borderRadius:"8px",color:"#d0d0d0",padding:"10px",fontSize:"13px",fontFamily:"'Cascadia Code',monospace",resize:"vertical",boxSizing:"border-box"},
    select:{background:"rgba(0,0,0,0.5)",border:"1px solid rgba(255,255,255,0.12)",borderRadius:"6px",color:"#d0d0d0",padding:"5px 10px",fontSize:"13px"},
    btn:(active)=>({padding:"8px 20px",borderRadius:"8px",border:"none",cursor:"pointer",fontWeight:700,fontSize:"14px",background:active?"rgba(59,130,246,0.3)":"rgba(255,255,255,0.05)",color:active?"#93c5fd":"#888",transition:"all 0.15s"}),
    th:{padding:"8px",textAlign:"left",color:"#777",fontWeight:600,fontSize:"12px",cursor:"pointer",userSelect:"none",borderBottom:"2px solid rgba(255,255,255,0.08)"},
    td:{padding:"6px 8px",borderBottom:"1px solid rgba(255,255,255,0.04)",fontSize:"13px"},
  };

  return(
    <div style={{minHeight:"100vh",background:"linear-gradient(160deg,#080810 0%,#0d1117 40%,#0a0f14 100%)",color:"#d0d0d0",fontFamily:"'Noto Sans SC','PingFang SC',system-ui,sans-serif",padding:"12px"}}>
      <div style={{textAlign:"center",marginBottom:"16px"}}>
        <h1 style={{fontSize:"22px",fontWeight:800,margin:0,letterSpacing:"3px",color:"#e2e8f0"}}>
          <span style={{color:"#f59e0b"}}>YGO</span> 实战卡价值分析
        </h1>
        <div style={{fontSize:"11px",color:"#475569",marginTop:"4px"}}>
          对局数据驱动 · {matches.length} 局已加载 {unresolvedStats.unresolved>0?` · ${unresolvedStats.unresolved}张未识别卡(${unresolvedStats.pct}%)`:""}
        </div>
      </div>

      <div style={{display:"flex",justifyContent:"center",gap:"4px",marginBottom:"14px",flexWrap:"wrap"}}>
        {TABS.map(t=>(
          <button key={t} onClick={()=>setTab(t)} style={{padding:"6px 14px",borderRadius:"7px",border:"none",cursor:"pointer",fontWeight:600,fontSize:"12px",background:tab===t?"rgba(245,158,11,0.2)":"rgba(255,255,255,0.04)",color:tab===t?"#fbbf24":"#666"}}>{TAB_LABELS[t]}</button>
        ))}
      </div>

      {["overview","card_value","combos"].includes(tab)&&matches.length>0&&(
        <div style={{display:"flex",gap:"12px",justifyContent:"center",marginBottom:"14px",flexWrap:"wrap",alignItems:"center"}}>
          <span style={{fontSize:"12px",color:"#666"}}>筛选：</span>
          <select value={filterMyDeck} onChange={e=>setFilterMyDeck(e.target.value)} style={S.select}>
            <option value="">所有我方卡组</option>
            {myDecks.map(d=><option key={d} value={d}>{d}</option>)}
          </select>
          <span style={{color:"#444"}}>vs</span>
          <select value={filterOpDeck} onChange={e=>setFilterOpDeck(e.target.value)} style={S.select}>
            <option value="">所有对方卡组</option>
            {opDecks.map(d=><option key={d} value={d}>{d}</option>)}
          </select>
          <span style={{fontSize:"12px",color:"#555"}}>({filtered.length}局)</span>
        </div>
      )}

      {/* ===== IMPORT ===== */}
      {tab==="import"&&(
        <div style={{maxWidth:"800px",margin:"0 auto"}}>
          {/* Player name config */}
          <div style={S.card}>
            <h2 style={{fontSize:"15px",color:"#fbbf24",marginBottom:"10px"}}>👤 设置"我方"玩家名</h2>
            <p style={{fontSize:"12px",color:"#666",marginBottom:"8px"}}>
              输入你的游戏名（多个名字用逗号分隔），工具会自动识别哪边是你。不填则默认player0为我方。
            </p>
            <input value={myNames} onChange={e=>setMyNames(e.target.value)} style={{...S.input,fontFamily:"inherit",height:"36px"}} placeholder="例如：终端terminal, 我的ID2" />
            {allPlayerNames.length>0&&(
              <div style={{marginTop:"8px",fontSize:"12px",color:"#555"}}>
                数据中出现的玩家名：
                <div style={{marginTop:"4px",display:"flex",gap:"4px",flexWrap:"wrap"}}>
                  {allPlayerNames.map(n=>(
                    <button key={n} onClick={()=>setMyNames(prev=>prev?(prev+","+n):n)} style={{padding:"3px 10px",borderRadius:"5px",border:"1px solid rgba(255,255,255,0.1)",background:"rgba(255,255,255,0.04)",color:"#aaa",fontSize:"12px",cursor:"pointer"}}>{n}</button>
                  ))}
                </div>
              </div>
            )}
          </div>

          <div style={S.card}>
            <h2 style={{fontSize:"15px",color:"#fbbf24",marginBottom:"10px"}}>📥 导入对局CSV</h2>
            <p style={{fontSize:"12px",color:"#666",marginBottom:"8px"}}>
              支持你的爬虫导出格式（含player0/player1结构）。粘贴CSV内容或上传文件。
            </p>
            <textarea value={csvText} onChange={e=>setCsvText(e.target.value)} rows={10} style={S.input} placeholder="粘贴CSV数据..." />
            <div style={{display:"flex",gap:"10px",marginTop:"10px",flexWrap:"wrap"}}>
              <button onClick={doImport} style={{padding:"10px 32px",borderRadius:"8px",border:"none",cursor:"pointer",fontWeight:800,fontSize:"15px",background:"linear-gradient(135deg,#f59e0b,#d97706)",color:"#fff"}}>导入数据</button>
              <label style={{...S.btn(false),cursor:"pointer",display:"inline-flex",alignItems:"center"}}>
                📂 上传CSV文件
                <input ref={fileRef} type="file" accept=".csv,.txt" onChange={handleFile} style={{display:"none"}}/>
              </label>
              {rawMatches.length>0&&(
                <button onClick={()=>{if(confirm("清空所有数据？")){setRawMatches([]);setFilterMyDeck("");setFilterOpDeck("");}}} style={{...S.btn(false),color:"#f87171"}}>🗑️ 清空</button>
              )}
            </div>
          </div>

          {matches.length>0&&(
            <div style={S.card}>
              <h3 style={{fontSize:"14px",color:"#4ade80",marginBottom:"8px"}}>✅ 已加载 {rawMatches.length} 条原始记录 → {matches.length} 局有效对局</h3>
              <div style={{fontSize:"12px",color:"#666"}}>
                我方卡组：{myDecks.join("、")||"—"} <br/>
                对方卡组：{opDecks.join("、")||"—"} <br/>
                {unresolvedStats.unresolved>0&&<span style={{color:"#f59e0b"}}>⚠️ {unresolvedStats.unresolved}张手牌未识别（ID形式），已从分析中排除</span>}
              </div>
            </div>
          )}
        </div>
      )}

      {/* ===== OVERVIEW ===== */}
      {tab==="overview"&&(
        <div style={{maxWidth:"900px",margin:"0 auto"}}>
          {!matches.length?<div style={{textAlign:"center",color:"#555",padding:"40px"}}>请先导入数据</div>:(<>
            <div style={{display:"flex",gap:"12px",flexWrap:"wrap",marginBottom:"20px"}}>
              {[
                {label:"总对局",val:myAnalysis.total,color:"#94a3b8"},
                {label:"胜",val:myAnalysis.wins,color:"#4ade80"},
                {label:"平",val:myAnalysis.draws,color:"#fbbf24"},
                {label:"负",val:myAnalysis.losses,color:"#f87171"},
                {label:"胜率",val:pct(myAnalysis.wr),color:"#f59e0b"},
              ].map(s=>(
                <div key={s.label} style={{flex:1,minWidth:"80px",background:"rgba(255,255,255,0.03)",borderRadius:"10px",padding:"12px",textAlign:"center",border:"1px solid rgba(255,255,255,0.06)"}}>
                  <div style={{fontSize:"22px",fontWeight:700,color:s.color}}>{s.val}</div>
                  <div style={{fontSize:"11px",color:"#555"}}>{s.label}</div>
                </div>
              ))}
            </div>

            <h2 style={{fontSize:"15px",color:"#fbbf24",marginBottom:"8px"}}>⚔️ 先后攻胜率</h2>
            <div style={{display:"flex",gap:"12px",flexWrap:"wrap",marginBottom:"20px"}}>
              {[{label:"先攻",data:turnStats.first},{label:"后攻",data:turnStats.second}].map(({label,data})=>(
                <div key={label} style={{flex:1,minWidth:"140px",background:"rgba(255,255,255,0.03)",borderRadius:"10px",padding:"14px",textAlign:"center",border:"1px solid rgba(255,255,255,0.06)"}}>
                  <div style={{fontSize:"13px",color:"#777"}}>{label}</div>
                  <div style={{fontSize:"28px",fontWeight:700,color:"#f59e0b"}}>{data.total>0?pct(data.wr):"—"}</div>
                  <div style={{fontSize:"12px",color:"#555"}}>{data.w}胜 {data.d}平 {data.l}负 / {data.total}局</div>
                </div>
              ))}
            </div>

            {myAnalysis.cards.length>0&&(<>
              <h2 style={{fontSize:"15px",color:"#fbbf24",marginBottom:"8px"}}>🏆 手牌价值 Top/Bottom 5</h2>
              <div style={{display:"flex",gap:"12px",flexWrap:"wrap",marginBottom:"20px"}}>
                {[
                  {title:"Top 5 正贡献",cards:[...myAnalysis.cards].filter(c=>c.handDelta!==null).slice(0,5),good:true},
                  {title:"Bottom 5 负贡献",cards:[...myAnalysis.cards].filter(c=>c.handDelta!==null).slice(-5).reverse(),good:false},
                ].map(({title,cards,good})=>(
                  <div key={title} style={{flex:1,minWidth:"250px",...S.card}}>
                    <h3 style={{fontSize:"13px",color:good?"#4ade80":"#f87171",marginBottom:"8px"}}>{title}</h3>
                    {cards.map(c=>(
                      <div key={c.card} style={{display:"flex",justifyContent:"space-between",alignItems:"center",padding:"4px 0"}}>
                        <CardChip name={c.card} small/>
                        <span style={{fontWeight:700,fontSize:"13px",color:deltaColor(c.handDelta)}}>{delta(c.handDelta)}</span>
                      </div>
                    ))}
                  </div>
                ))}
              </div>
            </>)}
          </>)}
        </div>
      )}

      {/* ===== CARD VALUE ===== */}
      {tab==="card_value"&&(
        <div style={{maxWidth:"1000px",margin:"0 auto"}}>
          {!matches.length?<div style={{textAlign:"center",color:"#555",padding:"40px"}}>请先导入数据</div>:(<>
            <div style={{display:"flex",gap:"8px",justifyContent:"center",marginBottom:"12px",flexWrap:"wrap",fontSize:"12px"}}>
              <span style={{color:"#666",lineHeight:"30px"}}>排序：</span>
              {[{k:"handDelta",l:"手牌Δ"},{k:"handWR",l:"在手胜率"},{k:"drawRate",l:"抽到率"},{k:"hT",l:"出现次数"},{k:"avgInDeck",l:"平均投入"}].map(({k,l})=>(
                <button key={k} onClick={()=>toggleSort(k)} style={{padding:"4px 12px",borderRadius:"6px",border:"none",cursor:"pointer",fontSize:"12px",fontWeight:600,background:sortKey===k?"rgba(245,158,11,0.2)":"rgba(255,255,255,0.04)",color:sortKey===k?"#fbbf24":"#777"}}>{l}<SortArrow k={k}/></button>
              ))}
            </div>

            <h2 style={{fontSize:"15px",color:"#fbbf24",marginBottom:"8px"}}>🔶 我方卡价值</h2>
            <div style={{overflowX:"auto",marginBottom:"24px"}}>
              <table style={{width:"100%",borderCollapse:"collapse"}}>
                <thead><tr>
                  {[{l:"卡名",k:null},{l:"平均投入",k:"avgInDeck"},{l:"抽到率",k:"drawRate"},{l:"出现",k:"hT"},{l:"在手 胜/平/负",k:null},{l:"在手胜率",k:"handWR"},{l:"不在手胜率",k:"noHandWR"},{l:"手牌Δ",k:"handDelta"}].map(({l,k})=>(
                    <th key={l} onClick={k?()=>toggleSort(k):undefined} style={{...S.th,cursor:k?"pointer":"default",color:sortKey===k?"#fbbf24":"#777"}}>{l}{k&&<SortArrow k={k}/>}</th>
                  ))}
                </tr></thead>
                <tbody>
                  {sortedCards(myAnalysis).map(c=>(
                    <tr key={c.card} onMouseEnter={e=>e.currentTarget.style.background="rgba(255,255,255,0.03)"} onMouseLeave={e=>e.currentTarget.style.background=""}>
                      <td style={S.td}><CardChip name={c.card} small/></td>
                      <td style={{...S.td,color:"#888"}}>×{c.avgInDeck.toFixed(1)}</td>
                      <td style={{...S.td,color:"#888"}}>{pct(c.drawRate)}</td>
                      <td style={{...S.td,color:"#888"}}>{c.hT}</td>
                      <td style={{...S.td,color:"#888"}}>{c.hW}/{c.hD}/{c.hL}</td>
                      <td style={{...S.td,color:c.handWR!==null&&c.handWR>=0.5?"#4ade80":"#f87171"}}>{pct(c.handWR)}</td>
                      <td style={{...S.td,color:"#888"}}>{pct(c.noHandWR)}</td>
                      <td style={{...S.td,fontWeight:700,color:deltaColor(c.handDelta)}}>{delta(c.handDelta)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {sortedCards(opAnalysis).length>0&&(<>
              <h2 style={{fontSize:"15px",color:"#60a5fa",marginBottom:"8px"}}>🔷 对方卡价值（对手在手时我方胜率）</h2>
              <div style={{overflowX:"auto"}}>
                <table style={{width:"100%",borderCollapse:"collapse"}}>
                  <thead><tr>
                    {["卡名","出现","对手在手我方胜率","对手不在手我方胜率","Δ"].map(l=>(
                      <th key={l} style={S.th}>{l}</th>
                    ))}
                  </tr></thead>
                  <tbody>
                    {sortedCards(opAnalysis).map(c=>(
                      <tr key={c.card}>
                        <td style={S.td}><CardChip name={c.card} small/></td>
                        <td style={{...S.td,color:"#888"}}>{c.hT}</td>
                        <td style={{...S.td,color:c.handWR!==null&&c.handWR>=0.5?"#4ade80":"#f87171"}}>{pct(c.handWR)}</td>
                        <td style={{...S.td,color:"#888"}}>{pct(c.noHandWR)}</td>
                        <td style={{...S.td,fontWeight:700,color:deltaColor(c.handDelta)}}>{delta(c.handDelta)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>)}
          </>)}
        </div>
      )}

      {/* ===== COMBOS ===== */}
      {tab==="combos"&&(
        <div style={{maxWidth:"900px",margin:"0 auto"}}>
          {!matches.length?<div style={{textAlign:"center",color:"#555",padding:"40px"}}>请先导入数据</div>:
          !combos.length?<div style={{textAlign:"center",color:"#555",padding:"40px"}}>数据不足（需组合同时在手≥2次）</div>:(<>
            <h2 style={{fontSize:"15px",color:"#fbbf24",marginBottom:"8px"}}>🔗 手牌组合胜率</h2>
            <div style={{overflowX:"auto"}}>
              <table style={{width:"100%",borderCollapse:"collapse"}}>
                <thead><tr>
                  {["组合","同时在手","胜/平/负","组合胜率","vs整体"].map(h=><th key={h} style={S.th}>{h}</th>)}
                </tr></thead>
                <tbody>
                  {combos.map(c=>{const vs=c.wr-myAnalysis.wr;return(
                    <tr key={c.a+c.b}>
                      <td style={S.td}><CardChip name={c.a} small/> <span style={{color:"#555"}}>+</span> <CardChip name={c.b} small/></td>
                      <td style={{...S.td,color:"#888"}}>{c.cT}</td>
                      <td style={{...S.td,color:"#888"}}>{c.cW}/{c.cD}/{c.cL}</td>
                      <td style={{...S.td,fontWeight:700,color:c.wr>=0.5?"#4ade80":"#f87171"}}>{pct(c.wr)}</td>
                      <td style={{...S.td,fontWeight:700,color:deltaColor(vs)}}>{delta(vs)}</td>
                    </tr>
                  );})}
                </tbody>
              </table>
            </div>
          </>)}
        </div>
      )}

      {/* ===== MATCHUP ===== */}
      {tab==="matchup"&&(
        <div style={{maxWidth:"900px",margin:"0 auto"}}>
          {!matches.length?<div style={{textAlign:"center",color:"#555",padding:"40px"}}>请先导入数据</div>:(<>
            <h2 style={{fontSize:"15px",color:"#fbbf24",marginBottom:"12px"}}>⚔️ 对局胜率矩阵</h2>
            <div style={{overflowX:"auto"}}>
              <table style={{borderCollapse:"collapse"}}>
                <thead><tr>
                  <th style={{...S.th,minWidth:"80px"}}>我方↓ / 对方→</th>
                  {matchupData.opDecks.map(d=><th key={d} style={{...S.th,textAlign:"center",minWidth:"80px"}}>{d}</th>)}
                </tr></thead>
                <tbody>
                  {matchupData.myDecks.map(md=>(
                    <tr key={md}>
                      <td style={{...S.td,fontWeight:700,color:"#fbbf24"}}>{md}</td>
                      {matchupData.opDecks.map(od=>{
                        const cell=matchupData.matrix[md][od];
                        if(!cell)return<td key={od} style={{...S.td,textAlign:"center",color:"#333"}}>—</td>;
                        return<td key={od} style={{...S.td,textAlign:"center",fontWeight:700,color:cell.wr>=0.55?"#4ade80":cell.wr<=0.45?"#f87171":"#888",background:cell.wr>=0.55?"rgba(74,222,128,0.06)":cell.wr<=0.45?"rgba(248,113,113,0.06)":"transparent"}}>
                          {pct(cell.wr)}<div style={{fontSize:"10px",fontWeight:400,color:"#555"}}>{cell.w}/{cell.d}/{cell.l} ({cell.total}局)</div>
                        </td>;
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>)}
        </div>
      )}

      {/* ===== DATA ===== */}
      {tab==="data"&&(
        <div style={{maxWidth:"1000px",margin:"0 auto"}}>
          {!matches.length?<div style={{textAlign:"center",color:"#555",padding:"40px"}}>请先导入数据</div>:(<>
            <div style={{display:"flex",gap:"10px",marginBottom:"16px",flexWrap:"wrap"}}>
              <button onClick={()=>{
                const lines=["卡名,平均投入,抽到率,出现次数,在手胜率,不在手胜率,手牌Δ"];
                sortedCards(myAnalysis).forEach(c=>lines.push(`${c.card},${c.avgInDeck.toFixed(1)},${pct(c.drawRate)},${c.hT},${pct(c.handWR)},${pct(c.noHandWR)},${delta(c.handDelta)}`));
                const blob=new Blob(["\uFEFF"+lines.join("\n")],{type:"text/csv"});
                const a=document.createElement("a");a.href=URL.createObjectURL(blob);a.download="卡价值分析.csv";a.click();
              }} style={S.btn(true)}>📊 导出分析CSV</button>
              <button onClick={()=>{
                const blob=new Blob([JSON.stringify({matches:filtered,analysis:{my:sortedCards(myAnalysis),combos,turnStats,matchup:matchupData}},null,2)],{type:"application/json"});
                const a=document.createElement("a");a.href=URL.createObjectURL(blob);a.download="ygo_analysis.json";a.click();
              }} style={S.btn(false)}>💾 导出JSON</button>
            </div>

            <h2 style={{fontSize:"15px",color:"#fbbf24",marginBottom:"8px"}}>📋 对局明细 ({filtered.length}局)</h2>
            <div style={{overflowX:"auto"}}>
              <table style={{width:"100%",borderCollapse:"collapse",fontSize:"12px"}}>
                <thead><tr>
                  {["#","时间","我方卡组","对方卡组","先后","结果","我方手牌"].map(h=><th key={h} style={S.th}>{h}</th>)}
                </tr></thead>
                <tbody>
                  {filtered.slice(0,100).map((m,i)=>(
                    <tr key={m.matchId+i}>
                      <td style={{...S.td,color:"#555"}}>{i+1}</td>
                      <td style={{...S.td,color:"#666",fontSize:"11px"}}>{m.playedAt}</td>
                      <td style={{...S.td,color:"#fbbf24"}}>{m.myDeck}</td>
                      <td style={{...S.td,color:"#60a5fa"}}>{m.opDeck}</td>
                      <td style={{...S.td,color:m.turn==="先"?"#4ade80":"#f87171"}}>{m.turn}</td>
                      <td style={{...S.td,fontWeight:700,color:m.result==="胜"?"#4ade80":m.result==="负"?"#f87171":"#fbbf24"}}>{m.result}</td>
                      <td style={S.td}>{m.myHand.map((c,j)=><CardChip key={j} name={c} small/>)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {filtered.length>100&&<div style={{textAlign:"center",color:"#555",padding:"10px",fontSize:"12px"}}>显示前100局...</div>}
            </div>

            <div style={{...S.card,marginTop:"16px"}}>
              <h3 style={{fontSize:"14px",color:"#94a3b8",marginBottom:"8px"}}>📖 指标说明</h3>
              <div style={{fontSize:"12px",color:"#666",lineHeight:2}}>
                <b style={{color:"#fbbf24"}}>手牌Δ</b> = 在手胜率 − 不在手胜率。正值=这张卡在手时更容易赢<br/>
                <b style={{color:"#fbbf24"}}>抽到率</b> = 该卡出现在初始手牌的频率<br/>
                <b style={{color:"#fbbf24"}}>平均投入</b> = 该卡在卡组中的平均张数<br/>
                <b style={{color:"#fbbf24"}}>组合胜率</b> = 两张卡同时在手时的胜率<br/>
                <b style={{color:"#94a3b8"}}>判断建议</b>：手牌Δ高且抽到率低→考虑增投；手牌Δ持续为负→考虑减投或替换
              </div>
            </div>
          </>)}
        </div>
      )}
    </div>
  );
}
