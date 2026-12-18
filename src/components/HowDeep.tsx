import type { CSSProperties } from "react";
import type { Dict } from "@/lib/i18n";
import { PencilDefs, SKETCHES, Strike, Tick, Wire } from "./Sketches";
import { Reveal } from "./Reveal";

/**
 * The long half of "How it works": a bounty's life told in six moments with a pen drawing each,
 * the places other boards ask for trust, and the parts Lonca runs on.
 */
export function HowDeep({ d }: { d: Dict["deep"] }) {
  return (
    <div id="hd" className="hd">
      <PencilDefs />
      <Reveal id="hd" />

      <header className="hd-head">
        <h2>{d.title}</h2>
        <p>{d.lede}</p>
      </header>

      <ol className="hd-story">
        {d.chapters.map(([when, h, p], i) => {
          const Sketch = SKETCHES[i];
          return (
            <li key={when} className={`hd-ch${i % 2 ? " flip" : ""}`}>
              <div className="hd-copy">
                <span className="hd-when">{when}</span>
                <h3>{h}</h3>
                <p>{p}</p>
              </div>
              <div className="hd-art"><Sketch /></div>
            </li>
          );
        })}
      </ol>

      <section className="hd-vs" aria-labelledby="hd-vs-title">
        <h2 id="hd-vs-title">{d.vsTitle}</h2>
        <div className="hd-table" role="table">
          <div className="hd-row hd-row-head" role="row">
            <span role="columnheader" className="hd-topic" />
            <span role="columnheader">{d.vsThem}</span>
            <span role="columnheader">{d.vsUs}</span>
          </div>
          {d.vs.map(([topic, them, us]) => (
            <div key={topic} className="hd-row" role="row">
              <span role="rowheader" className="hd-topic">{topic}</span>
              <span role="cell" className="hd-them"><span className="hd-x">{them}<Strike /></span></span>
              <span role="cell" className="hd-us"><Tick />{us}</span>
            </div>
          ))}
        </div>
      </section>

      <section className="hd-stack" aria-labelledby="hd-stack-title">
        <header className="hd-head">
          <h2 id="hd-stack-title">{d.stackTitle}</h2>
          <p>{d.stackLede}</p>
        </header>
        <div className="hd-cols">
          {d.stack.map((nodes, c) => (
            <div key={d.cols[c]} className="hd-col-wrap" style={{ "--c": c } as CSSProperties}>
              {c > 0 && <Wire />}
              <div className={`hd-col hd-col-${c}`}>
                <h3>{d.cols[c]}</h3>
                <ul>
                  {nodes.map(([name, role]) => (
                    <li key={name} className={name === "Trustless Work" ? "hd-prize" : undefined}>
                      <b>{name}</b><span>{role}</span>
                      {name === "Trustless Work" && <em className="hd-note">{d.stackNote}</em>}
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
