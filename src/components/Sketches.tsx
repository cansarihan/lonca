import type { CSSProperties, ReactNode } from "react";

/**
 * Pen drawings for the landing's "Follow the prize" story. Every stroke has pathLength 1, so CSS
 * can draw it in order (--i) once the sketch scrolls into view; a displacement filter gives the
 * line a hand-drawn wobble. Labels are code and numbers, so they read the same in every language.
 */
type Kind = "ink" | "pen" | "warn";
const order = (i: number) => ({ "--i": i }) as CSSProperties;
const P = ({ d, i, k = "ink" }: { d: string; i: number; k?: Kind }) => <path d={d} pathLength={1} className={k} style={order(i)} />;
const C = ({ x, y, r, i, k = "ink" }: { x: number; y: number; r: number; i: number; k?: Kind }) => <circle cx={x} cy={y} r={r} pathLength={1} className={k} style={order(i)} />;
const N = ({ x, y, i, children, size, anchor = "middle" }: { x: number; y: number; i: number; children: ReactNode; size?: number; anchor?: "start" | "middle" | "end" }) => (
  <text x={x} y={y} textAnchor={anchor} className="note" style={{ ...order(i), fontSize: size }}>{children}</text>
);

function Frame({ children }: { children: ReactNode }) {
  return (
    <svg className="sk" viewBox="0 0 360 300" aria-hidden focusable="false">
      <g filter="url(#hd-pencil)">{children}</g>
    </svg>
  );
}

/** The prize drops into the escrow in the same call that posts the bounty; Reflector prices a local-currency prize. */
const Vault = () => (
  <Frame>
    <P i={0} d="M96 118 C140 115 206 116 252 119 C255 160 254 205 251 246 C200 249 146 248 94 245 C92 200 93 160 96 118 Z" k="pen" />
    <C i={1} x={174} y={182} r={40} k="pen" />
    <P i={2} d="M174 150 L174 214 M142 182 L206 182" k="pen" />
    <P i={2} d="M110 140 L110 160 M110 204 L110 224" k="pen" />
    <P i={3} d="M148 118 L200 118" />
    <C i={4} x={174} y={56} r={22} />
    <N i={4} x={174} y={63} size={17}>8.70</N>
    <P i={5} d="M174 82 C177 92 171 100 174 110 M167 102 L174 112 L181 102" />
    <P i={6} d="M264 34 L338 30 L341 74 L266 78 Z" k="pen" />
    <P i={6} d="M288 54 C292 45 314 45 318 54 C314 63 292 63 288 54" k="pen" />
    <N i={7} x={303} y={102}>R$ 50</N>
    <P i={8} d="M262 60 C238 50 222 54 202 58 M210 51 L200 58 L210 65" />
    <N i={8} x={232} y={40} size={17}>reflector</N>
    <P i={9} d="M96 258 C96 265 100 267 110 267 L238 267 C248 267 252 265 252 258" k="pen" />
    <N i={10} x={174} y={292}>create_bounty() + fund_escrow()</N>
  </Frame>
);

/** A passkey signs; the browser ticks each line of the transaction and strikes the swapped one. */
const Passkey = () => (
  <Frame>
    <P i={0} d="M60 40 C60 32 66 28 74 28 L138 28 C146 28 150 32 150 40 L150 252 C150 260 146 264 138 264 L74 264 C66 264 60 260 60 252 Z" k="pen" />
    <P i={1} d="M94 40 L116 40" k="pen" />
    <P i={2} d="M80 120 L80 106 L94 106 M116 106 L130 106 L130 120 M130 160 L130 174 L116 174 M94 174 L80 174 L80 160" />
    <P i={3} d="M96 128 L96 135 M114 128 L114 135 M105 128 L105 146 L100 146 M95 156 C100 163 110 163 115 156" />
    <P i={4} d="M196 40 L320 40 L320 236 L308 228 L296 236 L284 228 L272 236 L260 228 L248 236 L236 228 L224 236 L212 228 L196 236 Z" k="pen" />
    <P i={5} d="M212 76 L276 76 M212 108 L270 108 M212 140 L280 140 M212 172 L264 172" k="pen" />
    <P i={6} d="M288 72 L295 80 L308 64" />
    <P i={7} d="M288 104 L295 112 L308 96" />
    <P i={8} d="M204 141 C232 136 262 145 286 138 M290 130 L306 148 M306 130 L290 148" k="warn" />
    <P i={9} d="M288 168 L295 176 L308 160" />
    <P i={10} d="M152 150 C166 144 176 140 190 140" k="pen" />
    <N i={11} x={258} y={268}>txCheck()</N>
    <N i={11} x={105} y={292}>fee: Lonca</N>
  </Frame>
);

/** An entry with its hash and a 1 USDC bond hanging off it, written into a ledger. */
const Bond = () => (
  <Frame>
    <N i={0} x={140} y={70}>submit()</N>
    <P i={1} d="M64 92 L216 88 L218 184 L66 188 Z" k="pen" />
    <P i={2} d="M64 92 L140 146 L216 88" k="pen" />
    <N i={3} x={140} y={176} size={17}>sha256 a3f9…</N>
    <P i={4} d="M218 100 C244 96 258 104 266 116" />
    <C i={5} x={276} y={138} r={22} />
    <N i={5} x={276} y={146} size={24}>1</N>
    <N i={6} x={276} y={186} size={17}>USDC bond</N>
    <P i={7} d="M140 192 C143 200 137 208 140 216 M133 208 L140 218 L147 208" />
    <P i={8} d="M60 224 L120 224 L120 256 L60 256 Z M150 224 L210 224 L210 256 L150 256 Z M240 224 L300 224 L300 256 L240 256 Z" k="pen" />
    <P i={9} d="M120 240 L150 240 M210 240 L240 240" k="pen" />
    <P i={9} d="M160 240 L200 240" />
    <N i={10} x={180} y={286}>ledger #5 482 113</N>
  </Frame>
);

/** A person and an agent reach the same brief: one through the page, one over MCP. */
const Agents = () => (
  <Frame>
    <C i={0} x={70} y={92} r={22} k="pen" />
    <P i={1} d="M38 172 C42 130 98 130 102 172" k="pen" />
    <P i={2} d="M262 72 L318 72 L318 118 L262 118 Z" />
    <P i={3} d="M290 72 L290 56" />
    <C i={3} x={290} y={51} r={5} />
    <P i={4} d="M278 90 L278 97 M302 90 L302 97 M280 106 L300 106" />
    <P i={5} d="M256 172 C258 134 322 134 324 172" />
    <P i={6} d="M146 150 L202 150 L216 164 L216 238 L146 238 Z M202 150 L202 164 L216 164" k="pen" />
    <P i={7} d="M158 182 L204 182 M158 198 L204 198 M158 214 L190 214" k="pen" />
    <P i={8} d="M92 182 C110 200 124 204 140 204 M132 197 L141 204 L132 211" k="pen" />
    <P i={9} d="M268 182 C250 200 236 204 222 204 M230 197 L221 204 L230 211" />
    <N i={10} x={86} y={236}>/b/42</N>
    <N i={10} x={276} y={236}>MCP</N>
    <N i={11} x={181} y={278}>1 USDC = 1 USDC</N>
  </Frame>
);

/** Seven days pass, anyone presses settle, the prize splits between the valid entries. */
const Settle = () => (
  <Frame>
    <P i={0} d="M50 70 L170 70 L170 190 L50 190 Z M50 98 L170 98" k="pen" />
    <P i={1} d="M80 58 L80 82 M140 58 L140 82" k="pen" />
    <N i={2} x={110} y={170} size={58}>7</N>
    <P i={3} d="M86 132 C80 104 138 100 140 136 C142 172 82 178 80 128" />
    <P i={4} d="M178 130 C196 120 210 120 224 128 M216 121 L226 129 L216 136" k="pen" />
    <P i={5} d="M232 112 C232 104 238 100 246 100 L318 100 C326 100 330 104 330 112 L330 140 C330 148 326 152 318 152 L246 152 C238 152 232 148 232 140 Z" />
    <N i={6} x={281} y={133}>settle()</N>
    <P i={7} d="M281 156 C262 186 236 206 216 230 M281 156 L276 230 M281 156 C302 186 322 206 334 230" k="pen" />
    <C i={8} x={212} y={250} r={14} />
    <C i={8} x={276} y={250} r={14} />
    <C i={8} x={338} y={250} r={14} />
    <N i={9} x={110} y={232}>7 days</N>
  </Frame>
);

/** Escrow to wallet, then the cash-out quote as a QR code. */
const Payout = () => (
  <Frame>
    <P i={0} d="M40 90 L130 90 L130 180 L40 180 Z" k="pen" />
    <C i={1} x={85} y={135} r={22} k="pen" />
    <N i={2} x={85} y={208}>claim()</N>
    <P i={3} d="M138 134 C170 118 200 118 228 130 M219 123 L230 131 L219 139" />
    <N i={4} x={184} y={106} size={17}>−0.3%</N>
    <P i={5} d="M236 104 L330 104 L330 176 L236 176 Z" />
    <P i={6} d="M298 126 L336 126 L336 154 L298 154 Z" />
    <C i={6} x={314} y={140} r={4} />
    <P i={7} d="M283 182 L283 196" k="pen" />
    <P i={8} d="M248 202 L318 202 L318 272 L248 272 Z" k="pen" />
    <P i={9} d="M254 208 L272 208 L272 226 L254 226 Z M294 208 L312 208 L312 226 L294 226 Z M254 248 L272 248 L272 266 L254 266 Z" />
    <P i={10} d="M284 242 L292 242 M296 254 L310 254 M282 262 L290 262 M300 236 L306 236 M300 266 L312 266" k="pen" />
    <N i={11} x={232} y={224} anchor="end">PIX</N>
    <N i={11} x={232} y={246} anchor="end">QRIS</N>
    <N i={11} x={232} y={268} anchor="end">PromptPay</N>
  </Frame>
);

export const SKETCHES = [Vault, Passkey, Bond, Agents, Settle, Payout];

/** The wobble filter, defined once per page. */
export function PencilDefs() {
  return (
    <svg width="0" height="0" style={{ position: "absolute" }} aria-hidden focusable="false">
      <filter id="hd-pencil" x="-5%" y="-5%" width="110%" height="110%">
        <feTurbulence type="fractalNoise" baseFrequency="0.035" numOctaves="2" seed="7" />
        <feDisplacementMap in="SourceGraphic" scale="3" />
      </filter>
    </svg>
  );
}

/** A scribble that crosses out a claim; drawn as the row scrolls in. */
export const Strike = () => (
  <svg className="hd-strike" viewBox="0 0 200 40" preserveAspectRatio="none" aria-hidden focusable="false">
    <path d="M2 24 C30 14 52 30 80 20 S130 26 160 16 S190 22 198 18" pathLength={1} />
  </svg>
);

export const Tick = () => (
  <svg className="hd-tick" viewBox="0 0 24 24" aria-hidden focusable="false">
    <path d="M4 13 L10 19 L21 5" pathLength={1} />
  </svg>
);

/** A wiggly arrow between two stack columns. */
export const Wire = () => (
  <svg className="hd-wire" viewBox="0 0 60 300" preserveAspectRatio="none" aria-hidden focusable="false">
    <g filter="url(#hd-pencil)">
      <path d="M4 70 C22 58 36 84 54 72 M46 64 L55 72 L46 80" vectorEffect="non-scaling-stroke" />
      <path d="M4 170 C24 182 34 158 54 170 M46 162 L55 170 L46 178" vectorEffect="non-scaling-stroke" />
    </g>
  </svg>
);
