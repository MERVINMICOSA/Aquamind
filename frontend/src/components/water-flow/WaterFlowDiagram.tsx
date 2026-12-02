import './WaterFlowDiagram.css'

/**
 * Static plumbing reference only. Both circulation pumps are externally powered
 * and cannot be started, stopped, or diagnosed from this website.
 */
export function WaterFlowDiagram() {
  return (
    <figure className="water-flow-diagram">
      <div className="water-flow-diagram__scroll">
        <svg className="water-flow-diagram__svg" viewBox="0 0 1240 555"
          role="img" aria-labelledby="aquaponics-flow-title"
          aria-describedby="aquaponics-flow-description">
          <title id="aquaponics-flow-title">Aquaponics water circulation diagram</title>
          <desc id="aquaponics-flow-description">
            Pump 1 draws water from the tilapia fish tank and sends it to the filter.
            Pump 2 moves filtered water to the upper lettuce raft. Water then travels
            by gravity through PVC to the lower raft and returns by gravity to the
            fish tank. The two pumps are powered externally; the diagram does not
            report live water flow or the operating status of either pump.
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
            Two external pumps · One filter · Two lettuce rafts · No reservoir
          </text>

          {/* Blue = pumped supply, from the tank through two distinct pumps. */}
          <path className="water-flow-diagram__pumped" d="M163 345 V237"
            markerEnd="url(#water-flow-pumped-arrow)" />
          <path className="water-flow-diagram__pumped" d="M279 161 H341"
            markerEnd="url(#water-flow-pumped-arrow)" />
          <path className="water-flow-diagram__pumped" d="M590 161 H626"
            markerEnd="url(#water-flow-pumped-arrow)" />
          <path className="water-flow-diagram__pumped" d="M850 161 H895"
            markerEnd="url(#water-flow-pumped-arrow)" />

          {/* Purple = passive gravity transfer and tank return. */}
          <path className="water-flow-diagram__gravity" d="M1042 232 V338"
            markerEnd="url(#water-flow-gravity-arrow)" />
          <path className="water-flow-diagram__gravity" d="M895 414 H300"
            markerEnd="url(#water-flow-gravity-arrow)" />

          {/* Pump 1: tank to filter. */}
          <rect x="68" y="95" width="210" height="136" rx="17"
            className="water-flow-diagram__equipment" />
          <circle cx="105" cy="129" r="18" className="water-flow-diagram__pump-icon" />
          <path d="M98 119 Q119 118 108 134 Q102 146 97 136" fill="none"
            stroke="#1878b8" strokeWidth="3" strokeLinecap="round" />
          <text x="133" y="135" className="water-flow-diagram__node-title">PUMP 1</text>
          <text x="90" y="174" className="water-flow-diagram__node-detail">
            Fish tank to filter
          </text>
          <text x="90" y="204" className="water-flow-diagram__node-note">
            Externally powered
          </text>

          {/* Filter between both pumps. Media and placement must match installation. */}
          <rect x="348" y="95" width="237" height="136" rx="17"
            className="water-flow-diagram__filter" />
          <text x="370" y="125" className="water-flow-diagram__node-title">FILTER</text>
          <rect x="370" y="144" width="46" height="39" rx="6"
            fill="#d9e6cf" stroke="#70966e" strokeWidth="1.5" />
          <path d="M380 153 H405 M380 163 H405 M380 173 H405"
            stroke="#70966e" strokeWidth="2" />
          <rect x="425" y="144" width="46" height="39" rx="6"
            fill="#d9e6cf" stroke="#70966e" strokeWidth="1.5" />
          <circle cx="437" cy="154" r="3" fill="#70966e" />
          <circle cx="456" cy="154" r="3" fill="#70966e" />
          <circle cx="445" cy="169" r="4" fill="#70966e" />
          <text x="480" y="161" className="water-flow-diagram__node-detail">
            Water
          </text>
          <text x="480" y="181" className="water-flow-diagram__node-detail">
            filtration
          </text>
          <text x="370" y="208" className="water-flow-diagram__node-note">
            Receives water from Pump 1
          </text>

          {/* Pump 2: filter to upper raft. */}
          <rect x="634" y="95" width="210" height="136" rx="17"
            className="water-flow-diagram__equipment" />
          <circle cx="671" cy="129" r="18" className="water-flow-diagram__pump-icon" />
          <path d="M664 119 Q685 118 674 134 Q668 146 663 136" fill="none"
            stroke="#1878b8" strokeWidth="3" strokeLinecap="round" />
          <text x="700" y="135" className="water-flow-diagram__node-title">PUMP 2</text>
          <text x="656" y="174" className="water-flow-diagram__node-detail">
            Filter to upper raft
          </text>
          <text x="656" y="204" className="water-flow-diagram__node-note">
            Externally powered
          </text>

          {/* Upper lettuce raft. */}
          <rect x="901" y="95" width="290" height="137" rx="17"
            className="water-flow-diagram__raft" />
          <text x="922" y="125" className="water-flow-diagram__node-title">
            UPPER LETTUCE RAFT
          </text>
          <text x="922" y="151" className="water-flow-diagram__node-detail">
            Receives Pump 2 water
          </text>
          <rect x="922" y="185" width="247" height="29" rx="7" fill="#b4e0eb" />
          <path d="M923 185 Q942 178 961 185 T999 185 T1037 185 T1075 185 T1113 185 T1151 185"
            fill="none" stroke="#54a8c7" strokeWidth="2" />
          {([964, 1041, 1118] as const).map(x => (
            <g key={x} transform={'translate(' + x + ' 0)'} aria-hidden="true">
              <path d="M0 186 V170" stroke="#458c51" strokeWidth="3" />
              <ellipse cx="-10" cy="166" rx="13" ry="8" fill="#7abc65" />
              <ellipse cx="10" cy="166" rx="13" ry="8" fill="#7abc65" />
            </g>
          ))}

          {/* Tank is both the intake for Pump 1 and the gravity return destination. */}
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

          {/* Lower lettuce raft. */}
          <rect x="901" y="345" width="290" height="139" rx="17"
            className="water-flow-diagram__raft" />
          <text x="922" y="375" className="water-flow-diagram__node-title">
            LOWER LETTUCE RAFT
          </text>
          <text x="922" y="401" className="water-flow-diagram__node-detail">
            Receives gravity overflow
          </text>
          <rect x="922" y="444" width="247" height="25" rx="7" fill="#b4e0eb" />
          {([964, 1041, 1118] as const).map(x => (
            <g key={x} transform={'translate(' + x + ' 0)'} aria-hidden="true">
              <path d="M0 445 V429" stroke="#458c51" strokeWidth="3" />
              <ellipse cx="-10" cy="425" rx="13" ry="8" fill="#7abc65" />
              <ellipse cx="10" cy="425" rx="13" ry="8" fill="#7abc65" />
            </g>
          ))}

          <text x="1058" y="269" className="water-flow-diagram__gravity-label">
            GRAVITY-FED
          </text>
          <text x="1058" y="289" className="water-flow-diagram__gravity-label">
            PVC TRANSFER
          </text>
          <text x="506" y="401" className="water-flow-diagram__gravity-label">
            GRAVITY RETURN
          </text>
          <text x="96" y="285" className="water-flow-diagram__pump-label">
            Pump 1 supply
          </text>
        </svg>
      </div>
      <figcaption className="water-flow-diagram__caption">
        <span>
          <i className="water-flow-diagram__legend-line water-flow-diagram__legend-line--pump" />
          Pump 1 and Pump 2 supply
        </span>
        <span>
          <i className="water-flow-diagram__legend-line water-flow-diagram__legend-line--gravity" />
          Gravity-fed transfer / return
        </span>
        <span className="water-flow-diagram__reference-note">
          Plumbing reference only — the arrows do not indicate measured flow or live pump operation.
        </span>
      </figcaption>
    </figure>
  )
}
