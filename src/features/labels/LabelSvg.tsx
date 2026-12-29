import type { SdsDocument } from '@/lib/sds/model'
import { contentOf, LINE_HEIGHT, pictogramsOf, textKinds, valueOf, wrap } from '@/lib/label/content'
import type { LabelElement, Paper } from '@/lib/label/model'
import { barcodePath, LABEL_FONT, measure, pictogramUrls, qrPath } from './graphics'

export interface LabelSvgProps {
  paper: Paper
  elements: LabelElement[]
  document: SdsDocument
  logo: string
  /** Text stamped on a label whose SDS has not been issued. */
  stamp: string
}

function Content({ element, value, logo }: { element: LabelElement; value: string; logo: string }) {
  const { x, y, w, h, size, kind } = element
  if (textKinds.includes(kind)) {
    const bold = kind === 'product' || kind === 'signal'
    return (
      <text fontSize={size} fontWeight={bold ? 700 : 400} fill="#000">
        {wrap(value, w, size, measure).map((line, i) => (
          // The measured length keeps a line in its box where another font is substituted.
          <tspan key={i} x={x} y={y + size + i * size * LINE_HEIGHT} textLength={line ? Math.min(w, measure(line, size) * (bold ? 1.04 : 1)) : undefined} lengthAdjust="spacingAndGlyphs">
            {line}
          </tspan>
        ))}
      </text>
    )
  }
  if (kind === 'pictograms') {
    const codes = pictogramsOf(value)
    const side = Math.min(h, w / Math.max(1, codes.length))
    return (
      <>
        {codes.map((code, i) => (
          <image key={code} data-pictogram={code} href={pictogramUrls[code]} x={x + i * side} y={y} width={side} height={side} />
        ))}
      </>
    )
  }
  if (kind === 'logo') return logo ? <image href={logo} x={x} y={y} width={w} height={h} preserveAspectRatio="xMinYMin meet" /> : null
  if (kind === 'qr') {
    const code = value ? qrPath(value) : null
    if (!code) return null
    const side = Math.min(w, h)
    return (
      <svg x={x} y={y} width={side} height={side} viewBox={`0 0 ${code.size} ${code.size}`} shapeRendering="crispEdges">
        <rect width={code.size} height={code.size} fill="#fff" />
        <path d={code.path} fill="#000" />
      </svg>
    )
  }
  const bars = value ? barcodePath(value) : null
  if (!bars) return null
  const text = Math.min(size, h * 0.3)
  return (
    <>
      <svg x={x} y={y} width={w} height={h - text * 1.2} viewBox={`0 0 ${bars.width} 1`} preserveAspectRatio="none" shapeRendering="crispEdges">
        <path d={bars.path} fill="#000" />
      </svg>
      <text x={x + w / 2} y={y + h - text * 0.2} fontSize={text} textAnchor="middle" fill="#000">
        {value}
      </text>
    </>
  )
}

/** The elements themselves, to go inside an SVG measured in millimetres. */
export function LabelBody({ paper, elements, document, logo, stamp }: LabelSvgProps) {
  const content = contentOf(document)
  return (
    <g fontFamily={LABEL_FONT}>
      <rect width={paper.w} height={paper.h} fill="#fff" />
      {elements.map((element) => (
        <g key={element.id} data-element={element.kind}>
          <Content element={element} value={valueOf(element, content, document)} logo={logo} />
        </g>
      ))}
      {stamp && (
        <text x={paper.w / 2} y={paper.h - 1} fontSize={Math.min(4, paper.w / 16)} textAnchor="middle" fill="#b00020" fontWeight={700}>
          {stamp}
        </text>
      )}
    </g>
  )
}
