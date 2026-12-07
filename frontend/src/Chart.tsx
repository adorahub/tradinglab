import { AreaSeries, ColorType, CrosshairMode, createChart, type IChartApi } from 'lightweight-charts'
import { useEffect, useRef } from 'react'
import { money } from './model'

export default function Chart({ points, light }: { points: { time: string; value: number }[]; light: boolean }) {
  const container = useRef<HTMLDivElement>(null)
  const chartRef = useRef<IChartApi | null>(null)
  useEffect(() => {
    if (!container.current || !points.length) return
    const grid = light ? '#e7ebf2' : '#212734'
    const chart = createChart(container.current, {
      autoSize: true,
      handleScroll: { mouseWheel: false, vertTouchDrag: false },
      layout: { background: { type: ColorType.Solid, color: light ? '#ffffff' : '#11151e' }, textColor: light ? '#566175' : '#8d97aa', attributionLogo: true, fontSize: 11 },
      grid: { vertLines: { visible: false }, horzLines: { color: grid } },
      crosshair: { mode: CrosshairMode.Normal },
      rightPriceScale: { borderColor: grid, minimumWidth: 72 },
      timeScale: { borderColor: grid, fixLeftEdge: true, fixRightEdge: true },
      localization: { priceFormatter: (value: number) => money(value).replace(/\.00$/, '') },
    })
    chartRef.current = chart
    const area = chart.addSeries(AreaSeries, {
      lineColor: '#40d5ae', topColor: 'rgba(38, 196, 154, 0.25)', bottomColor: 'rgba(38, 196, 154, 0.015)',
      lineWidth: 2, priceLineVisible: false, lastValueVisible: true,
    })
    area.setData(points)
    chart.timeScale().fitContent()
    return () => { chart.remove(); chartRef.current = null }
  }, [points, light])
  return <div className="chart" aria-label="Interactive realized performance chart">
    {points.length ? <><div className="chart-canvas" ref={container} /><button className="chart-reset quiet" onClick={() => chartRef.current?.timeScale().fitContent()}>Fit chart</button></> : <div className="empty">No closed trades in this selection.</div>}
  </div>
}
