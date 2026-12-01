import { ArrowUpRight } from "lucide-react";

export interface StudioStartingPoint {
  id: string;
  title: string;
  detail: string;
  kind: "video" | "image";
  example: string;
  direction: string;
}

export const STUDIO_STARTING_POINTS: readonly StudioStartingPoint[] = [
  { id: "launch", title: "Product film", detail: "Show the product. Make the benefit clear.", kind: "video", example: "Make a 25-second product launch film. Open with the problem, demonstrate the real product, and finish with one clear invitation.", direction: "Build the story around real product actions and supplied assets. Use deliberate close-ups, a clear reveal and a coherent original visual language. Do not invent product capabilities." },
  { id: "explain", title: "Explain an idea", detail: "Turn a complex thought into an aha moment.", kind: "video", example: "Make a 30-second visual explainer. Introduce one surprising question, explain the mechanism with clear visuals, and leave the viewer with a memorable answer.", direction: "Use one idea per beat. Construct diagrams and comparisons from the actual subject and verified facts. Choose images that explain rather than merely decorate. Give important information time to be understood." },
  { id: "footage", title: "Shape a story", detail: "Find the strongest moments in your footage.", kind: "video", example: "Edit my footage into a 30-second story. Find the strongest opening, keep natural speech, use relevant detail shots, and finish with a satisfying payoff.", direction: "Use the supplied footage as evidence. Preserve meaningful speech, choose purposeful cutaways and keep the subject well framed. Let narration guide visual cuts; music is optional timing guidance." },
  { id: "type", title: "Words in motion", detail: "Let typography carry the rhythm.", kind: "video", example: "Create a 20-second typography-led film about an idea I care about. Use a strong hierarchy, deliberate motion, and a few memorable visual metaphors.", direction: "Make typography an original composition system. Reveal words with intent and readable timing. Avoid a competing caption strip that repeats the headline, and vary the construction while keeping one visual language." },
  { id: "poster", title: "Make a statement", detail: "An editable poster with a distinct point of view.", kind: "image", example: "Design an editorial poster with a striking focal image, a confident headline and plenty of breathing room. Keep text and key graphic elements editable.", direction: "Create an original image composition with a clear focal point and intentional typography. Keep text, logos, shapes and diagrams as native editable elements; separate photographic artwork from text. Respect supplied visual references." },
];

function DirectionArt({ id }: { id: string }) {
  return <svg viewBox="0 0 320 176" aria-hidden="true" focusable="false">
    {id === "launch" && <>
      <rect width="320" height="176" fill="#d8e7d5"/><ellipse cx="202" cy="149" rx="75" ry="11" fill="#213e31" opacity=".14"/>
      <g transform="translate(178 27) rotate(12)"><rect width="72" height="113" rx="14" fill="#244335"/><rect x="8" y="29" width="56" height="48" rx="3" fill="#e8efd8"/><path d="M26 42h23M26 49h16M26 57h19" stroke="#244335" strokeWidth="3"/></g>
      <text x="23" y="65" fontSize="27" fontWeight="800" fill="#213e31">A better</text><text x="23" y="96" fontSize="27" fontWeight="800" fill="#213e31">everyday.</text><path d="M24 117h82" stroke="#315b45" strokeWidth="2"/>
    </>}
    {id === "explain" && <>
      <rect width="320" height="176" fill="#eae4d9"/><circle cx="167" cy="90" r="45" fill="#ee9268"/><ellipse cx="167" cy="90" rx="109" ry="31" fill="none" stroke="#473b36" strokeWidth="2" transform="rotate(-20 167 90)"/><circle cx="71" cy="123" r="9" fill="#473b36"/><path d="M222 34l29-10h42" fill="none" stroke="#473b36"/><text x="21" y="36" fill="#473b36" fontSize="19" fontWeight="700">What if?</text>
    </>}
    {id === "footage" && <>
      <rect width="320" height="176" fill="#203d4e"/><path d="M0 134L65 65l50 50 55-83 82 91 40-35 28 42v46H0Z" fill="#608a85"/><path d="M83 108l32 7 55-83 26 29-26-11Z" fill="#dae4d4"/><circle cx="261" cy="35" r="18" fill="#e8c784"/><path d="M30 25H15v16m275 94h15v16M15 135v16h15M290 25h15v16" stroke="#eef0e7" strokeWidth="2" fill="none"/><rect x="23" y="137" width="81" height="20" rx="3" fill="#f0e9d5"/><text x="32" y="151" fill="#203d4e" fontSize="12" fontWeight="700">THE MOMENT</text>
    </>}
    {id === "type" && <>
      <rect width="320" height="176" fill="#dacfef"/><text x="19" y="83" fontSize="66" fontWeight="900" fill="#332b47" letterSpacing="-5">MAKE</text><text x="67" y="146" fontSize="66" fontWeight="900" fill="#332b47" letterSpacing="-5">IT MOVE</text><path d="M251 25v37m-18-18h37" stroke="#705292" strokeWidth="4"/>
    </>}
    {id === "poster" && <>
      <rect width="320" height="176" fill="#dd674d"/><circle cx="235" cy="88" r="62" fill="#efc8a2"/><path d="M200 143l38-111 38 111Z" fill="#352b31"/><text x="22" y="44" fontSize="13" letterSpacing="3" fill="#352b31">A NEW PERSPECTIVE</text><text x="20" y="99" fontSize="44" fontWeight="900" fill="#352b31" letterSpacing="-2">Stand</text><text x="20" y="139" fontSize="44" fontWeight="900" fill="#352b31" letterSpacing="-2">apart.</text>
    </>}
  </svg>;
}

export function StudioStartingPoints({ selected, disabled, onChoose }: { selected: string; disabled: boolean; onChoose(point: StudioStartingPoint): void }) {
  return <section className="studio-starting-points" aria-labelledby="studio-start-heading">
    <header><div><p className="studio-eyebrow">A place to begin</p><h2 id="studio-start-heading">Different stories. Your direction.</h2></div><p>Choose a starting point, then make the brief your own.</p></header>
    <div className="studio-start-grid">{STUDIO_STARTING_POINTS.map((point) => <button type="button" key={point.id} className="studio-start-card" aria-pressed={selected === point.id} disabled={disabled} onClick={() => onChoose(point)} data-testid={`studio-start-${point.id}`}>
      <div className="studio-start-art"><DirectionArt id={point.id}/></div><span className="studio-start-title">{point.title}<ArrowUpRight size={16}/></span><span className="studio-start-detail">{point.detail}</span>
    </button>)}</div>
  </section>;
}
