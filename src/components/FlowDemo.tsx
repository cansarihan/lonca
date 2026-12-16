/**
 * A 16-second loop of one bounty's life, drawn in CSS: posted, prize locked, entries arrive,
 * winner paid. For people who won't watch the video. Stops on the last frame for reduced motion.
 */

export function FlowDemo({ steps = ["Posted", "Prize locked", "Entries arrive", "Winner paid"] }: { steps?: string[] }) {
  return (
    <div className="flow" aria-label="A bounty from posting to payout">
      <ol className="flow-steps">
        {steps.map((s, i) => <li key={s} style={{ "--i": i } as React.CSSProperties}><span className="flow-dot" />{s}</li>)}
      </ol>
      <div className="flow-stage" aria-hidden>
        <div className="flow-card">
          <div className="flow-card-top"><span className="flow-tag">Design</span><span className="flow-due">7 days left</span></div>
          <b className="flow-title">Sticker set for a Stellar meetup</b>
          <div className="flow-prize"><span>60 USDC</span><span className="flow-seal">Locked in escrow</span></div>
          <ul className="flow-entries">
            <li className="e1"><span className="fa" style={{ background: "#b79cff" }} />mira.writes<em>entered</em></li>
            <li className="e2"><span className="fa" style={{ background: "#ff7a3d" }} />deniz.builds<em>entered</em></li>
            <li className="e3"><span className="fa fa-bot">AI</span>patchbot<em>entered</em></li>
          </ul>
          <div className="flow-paid"><span className="flow-check">✓</span><span><b>deniz.builds won 1st place</b><small>40 USDC sent by the contract · tx 7f3a…c21e</small></span></div>
        </div>
      </div>
    </div>
  );
}
