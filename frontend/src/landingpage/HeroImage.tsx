import { animate, useReducedMotion } from 'framer-motion'
import { useEffect, useRef, useState } from 'react'

const width = 1215
const height = 1295
const columns = 20
const rows = 10
const pieces = Array.from({ length: columns * rows }, (_, index) => {
  const column = index % columns
  const row = Math.floor(index / columns)
  const x = Math.round(column * width / columns)
  const y = Math.round(row * height / rows)
  const angle = index * 2.39996
  const distance = 45 + (index % 17) * 11

  return {
    x,
    y,
    width: Math.round((column + 1) * width / columns) - x,
    height: Math.round((row + 1) * height / rows) - y,
    offsetX: Math.cos(angle) * distance - 65,
    offsetY: Math.sin(angle) * distance,
    delay: column / columns * 0.15 + (index % 9) * 0.01,
  }
})

export default function HeroImage() {
  const reducedMotion = useReducedMotion()
  const image = useRef<HTMLImageElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const [loaded, setLoaded] = useState(false)
  const [assembled, setAssembled] = useState(false)

  useEffect(() => {
    if (reducedMotion || !loaded || assembled) return
    const source = image.current
    const context = canvas.current?.getContext('2d')
    if (!source || !context) {
      setAssembled(true)
      return
    }

    const animation = animate(0, 1, {
      duration: 2.4,
      ease: 'linear',
      onUpdate: progress => {
        context.clearRect(0, 0, width, height)
        for (const piece of pieces) {
          const step = Math.max(0, Math.min(1, (progress - piece.delay) / (1 - piece.delay)))
          const remaining = (1 - step) ** 3
          const scatter = remaining + Math.sin(Math.PI * step) * 0.65
          context.globalAlpha = Math.min(1, 0.25 + step * 2)
          context.drawImage(source, piece.x, piece.y, piece.width, piece.height,
            piece.x + piece.offsetX * scatter, piece.y + piece.offsetY * scatter, piece.width, piece.height)
        }
      },
      onComplete: () => setAssembled(true),
    })
    return () => animation.stop()
  }, [assembled, loaded, reducedMotion])

  return (
    <div className="landing-hero-art">
      <img
        ref={image}
        className="public-hero-image"
        src="/edgeaura-hero-neutral.png"
        alt="EdgeAura dashboard preview with a trading calendar, AI insights, and activity updates"
        width={width}
        height={height}
        style={{ opacity: reducedMotion || assembled ? 1 : 0 }}
        onLoad={() => setLoaded(true)}
        onError={() => setAssembled(true)}
      />
      {loaded && !assembled && !reducedMotion && (
        <canvas ref={canvas} className="landing-hero-pieces" width={width} height={height} aria-hidden="true" />
      )}
    </div>
  )
}
