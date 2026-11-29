/** Original SVG building blocks for deterministic, editable source scenes. */
export const sceneRecipes = {
  documentary: { title: "Editorial documentary", composition: "plate", motion: "push", ink: "#f4ece0", base: "#222a26", accent: "#d19b6a", sound: "Hold narration across a detail insert." },
  archive: { title: "Archival scrapbook", composition: "prints", motion: "stack", ink: "#302417", base: "#e5d8bb", accent: "#994b31", sound: "A soft paper cue as the second print lands." },
  launch: { title: "Product launch", composition: "spotlight", motion: "rise", ink: "#f7f2ff", base: "#161322", accent: "#b19cfa", sound: "Build to one reveal accent." },
  walkthrough: { title: "Screen walkthrough", composition: "screen", motion: "cursor", ink: "#e8f4ff", base: "#102337", accent: "#71bcc6", sound: "Place interface clicks on demonstrated actions." },
  kinetic: { title: "Kinetic type", composition: "type", motion: "slide", ink: "#fff3cc", base: "#302119", accent: "#ef9658", sound: "Accent the stressed word." },
  science: { title: "Scientific explanation", composition: "orbit", motion: "orbit", ink: "#e3faef", base: "#123032", accent: "#addd91", sound: "Keep narration clear through the construction." },
  geography: { title: "Geographic route", composition: "route", motion: "trace", ink: "#fbf3ce", base: "#283328", accent: "#f5b15d", sound: "Mark the arrival, then leave space." },
  data: { title: "Data explanation", composition: "bars", motion: "grow", ink: "#eef4fc", base: "#192d45", accent: "#83c7ec", sound: "Time the comparison to the spoken value." },
  parallax: { title: "Object in depth", composition: "depth", motion: "parallax", ink: "#f6ebf7", base: "#342935", accent: "#e8adc5", sound: "Use a spatial bed behind the object move." },
  montage: { title: "Social montage", composition: "strip", motion: "pan", ink: "#ffead6", base: "#30211e", accent: "#fd825a", sound: "Use transient accents only on picture changes." },
} as const;
export type RecipeId = keyof typeof sceneRecipes;

const mediaSlots: Record<RecipeId, readonly string[]> = {
  documentary: ["subject.jpg"], archive: ["subject.jpg", "detail.jpg"], launch: ["subject.png"],
  walkthrough: ["screen.jpg"], kinetic: [], science: [], geography: [], data: [],
  parallax: ["background.jpg", "subject.png"], montage: ["subject.jpg", "detail.jpg"],
};

export function recipeDetails(id: RecipeId) {
  const recipe = sceneRecipes[id];
  return {
    id, title: recipe.title, tags: [recipe.composition, recipe.motion], renderer: "html" as const,
    media_slots: mediaSlots[id].map((file) => ({ file: `assets/${file}`, kind: "image" as const })),
    duration_seconds: { min: 1, suggested: 4, max: 8 },
    parameters: [
      { key: "headline", label: "Headline", type: "text", default: recipe.title },
      { key: "accent", label: "Accent", type: "color", default: recipe.accent },
      { key: "seconds", label: "Motion duration", type: "number", default: 4, min: 1, max: 8 },
      ...(id === "kinetic" ? [{ key: "word", label: "Display word", type: "text", default: "MOVE" }] : []),
      ...(id === "data" ? [
        { key: "data_labels", label: "Bar labels (separate with |, up to 8)", type: "text", default: "" },
        { key: "data_values", label: "Bar values (comma-separated numbers)", type: "text", default: "" },
        { key: "unit", label: "Value unit", type: "text", default: "" },
      ] : []),
    ],
    editable: ["headline", "accent", ...(id === "kinetic" ? ["word"] : []), ...(id === "data" ? ["data_labels", "data_values", "unit"] : [])],
    requirements: ["html-renderer", ...(mediaSlots[id].length ? ["authorized image media"] : [])],
    performance: mediaSlots[id].length > 1 ? "moderate" : "light",
    source_rights: "Original LayerStage source. Media licensing follows each supplied asset.",
    sound: recipe.sound,
  };
}

/** Empty slots keep element identities stable while every bar comes from the supplied data. */
const dataChart = `<g id="subject">${Array.from({ length: 8 }, (_, index) => `<g id="bar-${index}" visibility="hidden"><rect id="bar-shape-${index}" data-layerstage-id="bar-${index}" data-layerstage-param="data_values"/><text id="bar-value-${index}" data-layerstage-id="bar-value-${index}" data-layerstage-param="data_values" text-anchor="middle" stroke="none" font-size="24"/><text id="bar-label-${index}" data-layerstage-id="bar-label-${index}" data-layerstage-param="data_labels" text-anchor="middle" stroke="none" font-size="24">${Array.from({ length: 4 }, (_, line) => `<tspan id="bar-label-${index}-${line}"/>`).join("")}</text></g>`).join("")}</g><path id="chart-baseline" d="M40 440H760"/><text id="chart-message" x="400" y="270" text-anchor="middle" stroke="none" font-size="25">Add chart labels and values</text><text id="chart-unit" data-layerstage-id="chart-unit" data-layerstage-param="unit" x="760" y="35" text-anchor="end" stroke="none" font-size="24"/>`;

const dataChartScript = `
const labels=String(params.data_labels||"").split("|").map(s=>s.trim());
const rawValues=String(params.data_values??"").split(",").map(s=>s.trim());
const values=rawValues.map(Number);
const chartValid=labels.length<=8&&labels.length===values.length&&labels.every(s=>s.length>0&&s.length<=28)&&rawValues.every(s=>/^[+-]?(?:\\d+\\.?\\d*|\\.\\d+)(?:e[+-]?\\d+)?$/i.test(s))&&values.every(Number.isFinite);
const chartEmpty=!String(params.data_labels||"").trim()&&!String(params.data_values??"").trim();
const message=document.getElementById("chart-message"),baseline=document.getElementById("chart-baseline");
const unit=String(params.unit||"").trim().slice(0,24);
document.getElementById("chart-unit").textContent=unit;
message.textContent=chartValid?"":chartEmpty?"Add chart labels and values":"Check chart labels and numeric values";
baseline.setAttribute("visibility",chartValid?"visible":"hidden");
const magnitude=chartValid?Math.max(...values.map(Math.abs),1):1;
const normalized=chartValid?values.map(v=>v/magnitude):[],low=Math.min(0,...normalized),rawHigh=Math.max(0,...normalized),high=rawHigh===0&&low===0?1:rawHigh,range=high-low;
const y=v=>80+(high-v)/range*340;
const zero=y(0),slot=720/labels.length;
const barNodes=Array.from({length:8},(_,i)=>({group:document.getElementById("bar-"+i),shape:document.getElementById("bar-shape-"+i),value:document.getElementById("bar-value-"+i),label:document.getElementById("bar-label-"+i),lines:Array.from({length:4},(_,line)=>document.getElementById("bar-label-"+i+"-"+line))}));
function drawData(progress){
  baseline.setAttribute("d","M40 "+zero+"H760");
  for(let i=0;i<barNodes.length;i++){
    const bar=barNodes[i],show=chartValid&&i<values.length;
    bar.group.setAttribute("visibility",show?"visible":"hidden");
    if(!show)continue;
    const end=zero+(y(normalized[i])-zero)*progress,x=40+slot*(i+.5);
    bar.shape.setAttribute("x",String(x-slot*.32));bar.shape.setAttribute("width",String(slot*.64));
    bar.shape.setAttribute("y",String(Math.min(zero,end)));bar.shape.setAttribute("height",String(Math.abs(end-zero)));
    bar.value.setAttribute("x",String(x));bar.value.setAttribute("y",String(end+(values[i]<0?30:-14)));
    const value=values[i],large=Math.abs(value)>=1e6||Math.abs(value)>0&&Math.abs(value)<.001;
    bar.value.textContent=large?value.toExponential(2):String(Number(value.toPrecision(6)));
    const labelSize=Math.max(16,Math.min(24,slot/5.6)),chars=Math.max(1,Math.floor(slot*.85/(labelSize*.56)));
    const lines=[];let remaining=labels[i].replace(/\\s+/g," ");
    while(remaining&&lines.length<4){let cut=Math.min(chars,remaining.length),space=remaining.lastIndexOf(" ",cut);const minimum=Math.max(1,remaining.length-chars*(3-lines.length));if(remaining.length>chars&&space>=minimum)cut=space;lines.push(remaining.slice(0,cut).trim());remaining=remaining.slice(cut).trim();}
    bar.label.setAttribute("font-size",String(labelSize));
    for(let n=0;n<bar.lines.length;n++){bar.lines[n].textContent=lines[n]||"";bar.lines[n].setAttribute("x",String(x));bar.lines[n].setAttribute("y",String(480+n*(labelSize+3)));}
  }
}`;

export function recipeSource(id: RecipeId, width: number, height: number) {
  const recipe = sceneRecipes[id];
  const panels: Record<typeof recipe.composition, string> = {
    plate: '<image id="subject" href="subject.jpg" width="800" height="565" preserveAspectRatio="xMidYMid slice"/><path d="M0 580H370"/>',
    prints: '<g transform="rotate(-5 360 240)"><rect width="640" height="460" fill="white"/><image href="subject.jpg" x="16" y="16" width="608" height="410"/></g><g id="subject"><rect x="390" y="245" width="355" height="266" fill="white"/><image href="detail.jpg" x="403" y="258" width="329" height="224"/></g>',
    spotlight: '<ellipse cx="400" cy="480" rx="270" ry="40" opacity=".25"/><image id="subject" href="subject.png" width="800" height="490"/>',
    screen: '<rect width="800" height="520" rx="18" fill="#243748"/><image href="screen.jpg" x="14" y="44" width="772" height="462"/><path id="subject" d="M0 0l9 55 12-18 23-3Z"/>',
    type: '<text id="subject" x="4" y="305" font-size="125" font-weight="800" data-layerstage-id="word" data-layerstage-param="word">MOVE</text><path d="M0 350H760"/>',
    orbit: '<g fill="none" stroke-width="3"><ellipse cx="400" cy="270" rx="300" ry="150"/><circle cx="400" cy="270" r="55"/></g><circle id="subject" r="24"/>',
    route: '<path id="subject" d="M70 440 Q130 130 300 200 T690 80" fill="none" stroke-width="8" pathLength="1"/><circle cx="70" cy="440" r="10"/><circle cx="690" cy="80" r="10"/>',
    bars: dataChart,
    depth: '<image href="background.jpg" width="800" height="540" preserveAspectRatio="xMidYMid slice"/><image id="subject" href="subject.png" width="800" height="540"/>',
    strip: '<g id="subject"><image href="subject.jpg" width="470" height="540" preserveAspectRatio="xMidYMid slice"/><image href="detail.jpg" x="482" width="470" height="540" preserveAspectRatio="xMidYMid slice"/></g>',
  };
  const transforms = { push:"translate(-14 -12) scale(" + "'+(1+p*.07)+'" + ")",stack:"translate(0 ' + (70*(1-e)) + ')",rise:"translate(0 ' + (45*(1-e)) + ')",cursor:"translate('+(150+370*p)+' '+(380-200*p)+')",slide:"translate('+(-90*(1-e))+' 0)",orbit:"translate('+(400+300*Math.cos(p*6.283))+' '+(270+150*Math.sin(p*6.283))+')",trace:"",grow:"translate(0 '+(440*(1-e))+') scale(1 '+e+')",parallax:"translate('+(-30+60*p)+' 0)",pan:"translate('+(-110*p)+' 0)" };
  const illustration = panels[recipe.composition].replaceAll('href="', 'href="assets/');
  return `<!doctype html><meta charset="utf-8"><style>*{box-sizing:border-box}body{margin:0;width:${width}px;height:${height}px;background:${recipe.base};color:${recipe.ink};overflow:hidden;font-family:Arial,sans-serif}main{position:absolute;inset:7%;display:flex;flex-direction:column;justify-content:center;gap:3vh}svg{width:100%;max-height:65vh}h1{font-size:min(7vw,9vh);line-height:1.04;margin:0;overflow-wrap:anywhere}</style><main><svg data-layerstage-id="art" data-layerstage-param="accent" viewBox="0 0 800 580" fill="${recipe.accent}" stroke="${recipe.accent}">${illustration}</svg><h1 data-layerstage-id="headline" data-layerstage-param="headline"></h1></main><script>const params=JSON.parse(new URLSearchParams(location.hash.slice(1)).get("params")||"{}");document.querySelector("h1").textContent=params.headline||${JSON.stringify(recipe.title)};const subject=document.querySelector("#subject"),art=document.querySelector("svg");if(/^#[\\da-f]{6}$/i.test(params.accent||"")){art.setAttribute("fill",params.accent);art.setAttribute("stroke",params.accent)}if(params.word&&subject.tagName==="text")subject.textContent=params.word;${id === "data" ? dataChartScript : ""}function seek(t){const p=Math.min(1,Math.max(0,t/(Number(params.seconds)||4))),e=1-Math.pow(1-Math.min(1,t/.65),3);${id === "data" ? "drawData(Math.max(0,e));" : `subject.setAttribute("transform",'${transforms[recipe.motion]}');`}if("${recipe.motion}"==="trace"){subject.style.strokeDasharray="1";subject.style.strokeDashoffset=String(1-p)}}window.layerstage={seek,params,duration:Number(params.seconds)||4,ready:document.fonts.ready};seek(0)</script>`;
}
