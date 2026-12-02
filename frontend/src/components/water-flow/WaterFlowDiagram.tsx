import './WaterFlowDiagram.css'

/**
 * A static plumbing reference, not live flow data or a pump control.
 * Circulation is provided by an externally powered pump.
 */
export function WaterFlowDiagram() {
  return (
    <figure className="water-flow-diagram">
      <div className="water-flow-diagram__scroll">
        <svg className="water-flow-diagram__svg" viewBox="0 0 1040 555"
          role="img" aria-labelledby="aquaponics-flow-title"
          aria-describedby="aquaponics-flow-description">
          <title id="aquaponics-flow-title">Aquaponics water circulation diagram</title>
          <desc id="aquaponics-flow-description">
            Water is pumped from the tilapia fish tank through filtration where
            fitted to the upper lettuce raft. PVC overflow supplies the lower
            lettuce raft by gravity, then water returns to the fish tank.
            This illustration does not report live water flow or pump status.
          </desc>
          <defs>
            <marker id="water-flow-pumped-arrow" markerWidth="11" markerHeight="11"
              refX="9" refY="5.5" orient="auto" markerUnits="userSpaceOnUse">
              <path d="M1 1 L9 5.5 L1 10 Z" fill="#1878b8" />
            </marker>
            <marker id="water-flow-gravity-arrow" markerWidth="11" markerHeight="11"
              refX="9" refY="5.5" orient="auto" markerUnits="userSpaceOnUse">
              <path d="M1 1 L9 5.5 L1 10 Z" fill="#6a58b6" />
            </marker>
          </defs>
          <text x="30" y="43" className="water-flow-diagram__heading">
            Continuous-loop aquaponics water flow
          </text>
          <text x="30" y="69" className="water-flow-diagram__subheading">
            One external pump · Two lettuce rafts · No reservoir
          </text>

          <path className="water-flow-diagram__pumped" d="M172 345 V234"
            markerEnd="url(#water-flow-pumped-arrow)" />
          <path className="water-flow-diagram__pumped" d="M280 161 H344"
            markerEnd="url(#water-flow-pumped-arrow)" />
          <path className="water-flow-diagram__pumped" d="M590 161 H674"
            markerEnd="url(#water-flow-pumped-arrow)" />
          <path className="water-flow-diagram__gravity" d="M829 232 V338"
            markerEnd="url(#water-flow-gravity-arrow)" />
          <path className="water-flow-diagram__gravity" d="M675 414 H294"
            markerEnd="url(#water-flow-gravity-arrow)" />

          <rect x="68" y="95" width="212" height="136" rx="17"
            className="water-flow-diagram__equipment" />
          <circle cx="104" cy="128" r="18" className="water-flow-diagram__pump-icon" />
          <path d="M97 118 Q118 117 107 133 Q101 145 96 135" fill="none"
            stroke="#1878b8" strokeWidth="3" strokeLinecap="round" />
          <text x="132" y="129" className="water-flow-diagram__node-title">EXTERNAL PUMP</text>
          <text x="90" y="170" className="water-flow-diagram__node-detail">
            Continuously powered
          </text>
          <text x="90" y="194" className="water-flow-diagram__node-note">
            No ESP32 relay control
          </text>

          <rect x="350" y="95" width="240" height="136" rx="17"
            className="water-flow-diagram__filter" />
          <text x="371" y="125" className="water-flow-diagram__node-title">FILTRATION</text>
          <rect x="371" y="141" width="43" height="38" rx="6"
            fill="#d9e6cf" stroke="#70966e" strokeWidth="1.5" />
          <path d="M380 150 H405 M380 160 H405 M380 170 H405"
            stroke="#70966e" strokeWidth="2" />
          <rect x="423" y="141" width="43" height="38" rx="6"
            fill="#d9e6cf" stroke="#70966e" strokeWidth="1.5" />
          <circle cx="434" cy="151" r="3" fill="#70966e" />
          <circle cx="452" cy="151" r="3" fill="#70966e" />
          <circle cx="443" cy="165" r="4" fill="#70966e" />
          <text x="476" y="155" className="water-flow-diagram__node-detail">Solids +</text>
          <text x="476" y="175" className="water-flow-diagram__node-detail">biofilter</text>
          <text x="371" y="208" className="water-flow-diagram__node-note">
            As fitted; confirm placement
          </text>

          <rect x="680" y="95" width="296" height="137" rx="17"
            className="water-flow-diagram__raft" />
          <text x="701" y="125" className="water-flow-diagram__node-title">UPPER LETTUCE RAFT</text>
          <text x="701" y="151" className="water-flow-diagram__node-detail">
            Receives pumped water
          </text>
          <rect x="702" y="185" width="252" height="29" rx="7" fill="#b4e0eb" />
          <path d="M703 185 Q720 178 735 185 T768 185 T801 185 T834 185 T867 185 T900 185 T933 185"
            fill="none" stroke="#54a8c7" strokeWidth="2" />
          {([745, 823, 901] as const).map(x => (
            <g key={x} transform={'translate(' + x + ' 0)'} aria-hidden="true">
              <path d="M0 186 V170" stroke="#458c51" strokeWidth="3" />
              <ellipse cx="-10" cy="166" rx="13" ry="8" fill="#7abc65" />
              <ellipse cx="10" cy="166" rx="13" ry="8" fill="#7abc65" />
            </g>
          ))}

          <rect x="55" y="345" width="238" height="139" rx="17"
            className="water-flow-diagram__tank" />
          <text x="76" y="375" className="water-flow-diagram__node-title">TILAPIA FISH TANK</text>
          <text x="76" y="401" className="water-flow-diagram__node-detail">
            Water source and return
          </text>
          <rect x="77" y="421" width="196" height="47" rx="8" fill="#b4e0eb" />
          <path d="M78 425 Q97 417 116 425 T154 425 T192 425 T230 425 T268 425"
            fill="none" stroke="#4baccb" strokeWidth="2" />
          <ellipse cx="190" cy="447" rx="29" ry="12" fill="#5286aa" />
          <path d="M163 446 L149 435 V459 Z" fill="#5286aa" />
          <circle cx="207" cy="443" r="2" fill="#fff" />

          <rect x="680" y="345" width="296" height="139" rx="17"
            className="water-flow-diagram__raft" />
          <text x="701" y="375" className="water-flow-diagram__node-title">LOWER LETTUCE RAFT</text>
          <text x="701" y="401" className="water-flow-diagram__node-detail">
            Receives gravity overflow
          </text>
          <rect x="702" y="444" width="252" height="25" rx="7" fill="#b4e0eb" />
          {([745, 823, 901] as const).map(x => (
            <g key={x} transform={'translate(' + x + ' 0)'} aria-hidden="true">
              <path d="M0 445 V429" stroke="#458c51" strokeWidth="3" />
              <ellipse cx="-10" cy="425" rx="13" ry="8" fill="#7abc65" />
              <ellipse cx="10" cy="425" rx="13" ry="8" fill="#7abc65" />
            </g>
          ))}

          <text x="845" y="270" className="water-flow-diagram__gravity-label">
            GRAVITY-FED
          </text>
          <text x="845" y="290" className="water-flow-diagram__gravity-label">
            PVC TRANSFER
          </text>
          <text x="413" y="401" className="water-flow-diagram__gravity-label">
            GRAVITY RETURN
          </text>
          <text x="104" y="286" className="water-flow-diagram__pump-label">
            Pumped supply
          </text>
        </svg>
      </div>
      <figcaption className="water-flow-diagram__caption">
        <span>
          <i className="water-flow-diagram__legend-line water-flow-diagram__legend-line--pump" />
          Pumped supply
        </span>
        <span>
          <i className="water-flow-diagram__legend-line water-flow-diagram__legend-line--gravity" />
          Gravity-fed transfer / return
        </span>
        <span className="water-flow-diagram__reference-note">
          Plumbing reference only — arrows do not indicate live pump operation or measured flow.
        </span>
      </figcaption>
    </figure>
  )
}
