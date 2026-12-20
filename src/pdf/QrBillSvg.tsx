import { Line, Path, Svg, Text, View } from '@react-pdf/renderer'
import { BILL_HEIGHT, BILL_WIDTH, type QrShape } from './qrBill'

/**
 * Distance entre le haut d'un `Text` (lineHeight 1) et sa ligne de base, en fraction de la
 * taille : mesurée sur le PDF produit (Helvetica et Helvetica-Bold, 6 à 11 pt).
 */
const BASELINE_FROM_TOP = 0.887

/**
 * Dessine le bulletin QR (210 × 105 mm) à partir des formes converties.
 * Traits et code QR en SVG ; les textes en `Text` positionnés par-dessus, car le
 * texte SVG ne s'affiche pas dans le gabarit de page (`layout`) de react-pdf.
 * Les tailles sont aussi données en style : sans elles, le gabarit mesure mal le SVG.
 */
export function QrBillSvg({ shapes }: { shapes: QrShape[] }) {
  const texts = shapes.flatMap((s) => (s.type === 'text' ? [s] : []))
  return (
    <View style={{ position: 'relative', width: BILL_WIDTH, height: BILL_HEIGHT }}>
      <Svg
        width={BILL_WIDTH}
        height={BILL_HEIGHT}
        viewBox={`0 0 ${BILL_WIDTH} ${BILL_HEIGHT}`}
        style={{ width: BILL_WIDTH, height: BILL_HEIGHT }}
      >
        {shapes.map((s, i) => {
          switch (s.type) {
            case 'path':
              return <Path key={i} d={s.d} fill={s.fill} />
            case 'line':
              return (
                <Line
                  key={i}
                  x1={s.x1}
                  y1={s.y1}
                  x2={s.x2}
                  y2={s.y2}
                  stroke="black"
                  strokeWidth={s.width}
                  {...(s.dash ? { strokeDasharray: `${s.dash} ${s.dash}` } : {})}
                />
              )
            default:
              return null
          }
        })}
      </Svg>
      {texts.map((t, i) => {
        const top = t.y - t.size * BASELINE_FROM_TOP
        const pos = t.anchor === 'end' ? { right: BILL_WIDTH - t.x } : { left: t.x }
        return (
          <Text
            key={i}
            style={{
              position: 'absolute',
              top,
              ...pos,
              fontFamily: t.bold ? 'Helvetica-Bold' : 'Helvetica',
              fontSize: t.size,
              lineHeight: 1,
              color: 'black',
            }}
          >
            {t.text}
          </Text>
        )
      })}
    </View>
  )
}
