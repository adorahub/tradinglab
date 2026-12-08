import { useEffect, useMemo, useRef, useState } from 'react'
import { AreaSeries, HistogramSeries, PriceScaleMode, BarSeries, CandlestickSeries, ColorType, CrosshairMode, LineStyle, LineSeries, TickMarkType, createChart, type IPriceLine, type Logical, type SeriesType, type Time, type UTCTimestamp } from 'lightweight-charts'
import type { Candle } from './replay'
import Drawings, { type Projection } from './Drawings'
import { heikinAshi, movingAverage } from './chartStudies'

export type Style = 'Candles' | 'OHLC' | 'Line' | 'Area' | 'Heikin-Ashi'
export const formats = { Candles: CandlestickSeries, OHLC: BarSeries, Line: LineSeries, Area: AreaSeries, 'Heikin-Ashi': CandlestickSeries }
export type OrderLevel = { price: number; title: string; color: string }
export type Display = { scale?: 'Linear' | 'Logarithmic' | 'Percentage'; grid?: boolean; volume?: boolean; sma?: boolean; ema?: boolean; period?: number; upColor?: string; downColor?: string }
export const scaleModes = { Linear: PriceScaleMode.Normal, Logarithmic: PriceScaleMode.Logarithmic, Percentage: PriceScaleMode.Percentage }
export const timeframes = [['Source', 0], ['1m', 60], ['2m', 120], ['3m', 180], ['5m', 300], ['10m', 600], ['15m', 900], ['30m', 1800], ['45m', 2700], ['1h', 3600], ['2h', 7200], ['3h', 10800], ['4h', 14400], ['6h', 21600], ['8h', 28800], ['12h', 43200], ['1D', 86400], ['1W', 604800], ['1M', -1], ['1Q', -2], ['1Y', -3]] as const

export default function MarketChart({ bars, style, light, drawingKey, height, revealedThrough, timeframe, timezone, display, levels, onPick, onEarlier, focusTime }: { bars: Candle[]; style: Style; light: boolean; drawingKey?: string; height: number; revealedThrough?: number; timeframe: number; timezone: string; display: Display; levels?: OrderLevel[]; onPick?: (price: number) => void; onEarlier?: () => void; focusTime?: number }) {
  const container = useRef<HTMLDivElement>(null)
  const dataRef = useRef(bars)
  const throughRef = useRef(revealedThrough)
  const [projection, setProjection] = useState<Projection | null>(null)
  const chartRef = useRef<ReturnType<typeof createChart> | null>(null)
  const updateData = useRef<((data: Candle[], identity: string) => void) | null>(null)
  const applyLevels = useRef<((levels: OrderLevel[]) => void) | null>(null)
  const pick = useRef(onPick)
  const loadEarlier = useRef(onEarlier)
  useEffect(() => { pick.current = onPick; loadEarlier.current = onEarlier }, [onPick, onEarlier])
  const [hovered, setHovered] = useState<Candle | null>(null)
  const seriesIdentity = (drawingKey ?? 'comparison') + ':' + timeframe + ':' + (focusTime ?? '')
  const focus = useRef(focusTime)
  useEffect(() => { focus.current = focusTime }, [focusTime])
  useEffect(() => {
    if (!container.current) return
    const grid = light ? '#edf0f5' : '#222a38'
    const axis = light ? '#dce3ec' : '#2e384a'
    const up = display.upColor ?? (light ? '#087f68' : '#30c6a3')
    const down = display.downColor ?? (light ? '#cc4150' : '#f06b79')
    const formatTime = new Intl.DateTimeFormat('en-GB', { timeZone: timezone, hour: '2-digit', minute: '2-digit' })
    const formatDate = new Intl.DateTimeFormat('en-GB', { timeZone: timezone, day: 'numeric', month: 'short' })
    const formatStamp = new Intl.DateTimeFormat('en-GB', { timeZone: timezone, dateStyle: 'medium', timeStyle: 'short' })
    const chart = createChart(container.current, {
      autoSize: true,
      layout: { background: { type: ColorType.Solid, color: light ? '#ffffff' : '#11151e' }, textColor: light ? '#46546b' : '#a0aabe', fontSize: 12 },
      grid: { vertLines: { color: grid, visible: display.grid !== false }, horzLines: { color: grid, visible: display.grid !== false } },
      rightPriceScale: { borderColor: axis, scaleMargins: { top: 0.16, bottom: 0.12 }, minimumWidth: 65 },
      localization: { timeFormatter: (time: Time) => typeof time === 'number' ? formatStamp.format(time * 1000) : '' },
      timeScale: {
        timeVisible: true, secondsVisible: false, rightOffset: 4, barSpacing: 9, minBarSpacing: 3, borderColor: axis, fixLeftEdge: true,
        tickMarkFormatter: (time: Time, type: TickMarkType) => typeof time === 'number'
          ? (type >= TickMarkType.Time ? formatTime : formatDate).format(time * 1000)
          : null,
      },
      crosshair: {
        mode: CrosshairMode.Normal,
        vertLine: { color: '#7d8da3', style: LineStyle.LargeDashed, labelBackgroundColor: '#354359' },
        horzLine: { color: '#7d8da3', style: LineStyle.LargeDashed, labelBackgroundColor: '#354359' },
      },
      handleScroll: { mouseWheel: true, pressedMouseMove: true, horzTouchDrag: true, vertTouchDrag: false },
      handleScale: { mouseWheel: true, pinch: true, axisPressedMouseMove: true },
    })
    chartRef.current = chart
    const series = chart.addSeries<SeriesType>(formats[style], {
      upColor: up, downColor: down, borderVisible: false,
      wickUpColor: up, wickDownColor: down, color: '#527bff',
      priceLineStyle: LineStyle.Dotted, lineColor: '#527bff', topColor: '#527bff66', bottomColor: '#527bff03',
    })
    let priceLines: IPriceLine[] = []
    applyLevels.current = next => {
      priceLines.forEach(line => series.removePriceLine(line))
      priceLines = next.map(level => series.createPriceLine({
        ...level, axisLabelVisible: true, lineWidth: 1, lineStyle: LineStyle.Dashed,
      }))
    }
    chart.subscribeClick(event => {
      if (!event.point || !pick.current) return
      const price = series.coordinateToPrice(event.point.y)
      if (price !== null) pick.current(price)
    })
    const volume = display.volume !== false ? chart.addSeries(HistogramSeries, { priceScaleId: 'volume', priceFormat: { type: 'volume' }, lastValueVisible: false, priceLineVisible: false }) : null
    if (volume) chart.priceScale('volume').applyOptions({ scaleMargins: { top: 0.82, bottom: 0 } })
    const createStudy = (color: string) => chart.addSeries(LineSeries, { color, lineWidth: 1, lastValueVisible: false, priceLineVisible: false })
    const sma = display.sma ? createStudy('#d8a84f') : null
    const ema = display.ema ? createStudy('#aa83f8') : null
    const scale = chart.timeScale()
    let previousIdentity = ''
    let previousTime: number | undefined
    let precision = 2
    updateData.current = (data, identity) => {
      const firstTime = data[0]?.time
      const priorRange = scale.getVisibleLogicalRange()
      const shift = previousIdentity === identity && previousTime !== firstTime
        ? data.findIndex(item => item.time === previousTime) : -1
      const reset = previousTime !== firstTime || previousIdentity !== identity
      if (reset) {
        previousTime = firstTime
        previousIdentity = identity
        precision = Math.max(2, ...data.slice(0, 120).flatMap(bar => [bar.open, bar.high, bar.low, bar.close]
          .map(price => Math.min(8, String(price).split('.')[1]?.length ?? 0))))
        series.applyOptions({ priceFormat: { type: 'price', precision, minMove: 10 ** -precision } })
      }
      const mode = display.scale ?? 'Linear'
      chart.priceScale('right').applyOptions({ mode: mode === 'Logarithmic' && data.some(bar => bar.low <= 0) ? PriceScaleMode.Normal : scaleModes[mode] })
      const plotted = style === 'Heikin-Ashi' ? heikinAshi(data) : data
      series.setData(plotted.map(bar => ({ ...bar, value: bar.close, time: bar.time as UTCTimestamp })))
      volume?.setData(data.flatMap(bar => bar.volume === undefined ? [] : [{ time: bar.time as UTCTimestamp, value: bar.volume, color: bar.close >= bar.open ? up + '70' : down + '70' }]))
      const study = (exponential: boolean) => movingAverage(data, display.period ?? 20, exponential).map(point => ({ ...point, time: point.time as UTCTimestamp }))
      sma?.setData(study(false))
      ema?.setData(study(true))
      if (shift > 0 && priorRange) {
        scale.setVisibleLogicalRange({ from: priorRange.from + shift, to: priorRange.to + shift })
      } else if (reset && data.length) {
        const width = container.current?.clientWidth ?? 670
        const visible = Math.max(18, Math.floor(width / (width < 500 ? 8 : 10)))
        const selected = focus.current === undefined ? -1 : data.findIndex(item => item.time >= focus.current!)
        const first = selected < 0 ? Math.max(0, data.length - visible) : Math.max(0, selected - 8)
        scale.setVisibleLogicalRange({ from: first, to: selected < 0 ? data.length + 4 : Math.min(data.length + 4, first + visible) })
      }
    }
    chart.subscribeCrosshairMove(event => {
      const candle = event.seriesData.get(series)
      if (candle && 'open' in candle) setHovered({ ...candle, time: Number(candle.time) })
      else if (typeof event.time === 'number') setHovered(dataRef.current.find(item => item.time === event.time) ?? null)
      else setHovered(null)
    })
    const view: Projection = {
      toScreen(point) {
        const data = dataRef.current
        if (!data.length || point.time > (throughRef.current ?? data.at(-1)!.time)) return null
        let low = 0, high = data.length - 1
        while (low < high) {
          const middle = (low + high) >>> 1
          if (data[middle].time < point.time) low = middle + 1
          else high = middle
        }
        const before = data[low - 1]
        const logical = point.time >= data[low].time ? low : before ? low - 1 + (point.time - before.time) / (data[low].time - before.time) : 0
        const x = scale.logicalToCoordinate(logical as Logical), y = series.priceToCoordinate(point.price)
        return x === null || y === null ? null : { x, y }
      },
      fromScreen(x, y, magnet) {
        const logical = scale.coordinateToLogical(x)
        const data = dataRef.current
        if (logical === null || !data.length) return null
        const index = Math.max(0, Math.min(data.length - 1, Math.round(logical)))
        const item = data[index]
        const price = series.coordinateToPrice(y)
        if (price === null) return null
        const prices = [item.open, item.high, item.low, item.close]
        const next = data[Math.min(data.length - 1, index + 1)]
        const prev = data[Math.max(0, index - 1)]
        const interval = logical >= index ? next.time - item.time : item.time - prev.time
        return {
          time: magnet ? item.time : item.time + interval * Math.max(-0.5, Math.min(0.5, logical - index)),
          price: magnet ? prices.reduce((a, b) => Math.abs(a - price) < Math.abs(b - price) ? a : b) : price,
        }
      },
    }
    let frame = 0
    const refresh = () => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(() => setProjection({ ...view }))
    }
    const element = container.current
    const observer = new ResizeObserver(refresh)
    observer.observe(element)
    scale.subscribeVisibleLogicalRangeChange(refresh)
    element.addEventListener('pointermove', refresh)
    let boundaryFrame = 0
    const requestEarlier = () => {
      cancelAnimationFrame(boundaryFrame)
      boundaryFrame = requestAnimationFrame(() => {
        if ((scale.getVisibleLogicalRange()?.from ?? Infinity) < 8) loadEarlier.current?.()
      })
    }
    element.addEventListener('wheel', refresh)
    element.addEventListener('wheel', requestEarlier, { passive: true })
    element.addEventListener('pointerup', requestEarlier)
    refresh()
    return () => {
      observer.disconnect()
      cancelAnimationFrame(frame)
      scale.unsubscribeVisibleLogicalRangeChange(refresh)
      element.removeEventListener('pointermove', refresh)
      element.removeEventListener('wheel', refresh)
      element.removeEventListener('wheel', requestEarlier)
      element.removeEventListener('pointerup', requestEarlier)
      cancelAnimationFrame(boundaryFrame)
      updateData.current = null; applyLevels.current = null; chartRef.current = null; chart.remove()
    }
  }, [style, light, timezone, display])
  useEffect(() => { dataRef.current = bars; throughRef.current = revealedThrough; updateData.current?.(bars, seriesIdentity); setHovered(null) }, [bars, style, light, timezone, revealedThrough, seriesIdentity, display])
  useEffect(() => { applyLevels.current?.(levels ?? []) }, [levels, style, light, timezone, display])
  const displayBars = useMemo(() => style === 'Heikin-Ashi' ? heikinAshi(bars) : bars, [bars, style])
  const activeBar = hovered ?? displayBars.at(-1)
  const formatPrice = (value: number) => value.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 8 })
  return <div className="replay-chart" style={{ height }}>
    <div className="replay-chart__readout" aria-label="Chart candle prices">
      {style === 'Heikin-Ashi' && <span>HA · transformed</span>}
      {activeBar && <><span className={activeBar.close >= activeBar.open ? 'positive' : 'negative'}>
        {activeBar.close >= activeBar.open ? '+' : ''}{formatPrice(activeBar.close - activeBar.open)}
      </span>{(['open', 'high', 'low', 'close'] as const).map(field =>
        <span key={field}><abbr title={field}>{field[0].toUpperCase()}</abbr> {formatPrice(activeBar[field])}</span>
      )}</>}
    </div>
    <div ref={container} className="chart-canvas" />
    {drawingKey && <Drawings key={drawingKey} projection={projection} storageKey={drawingKey} timeframe={timeframe} />}
    <button className="quiet chart-reset" onClick={() => chartRef.current?.timeScale().fitContent()}>Fit chart</button></div>
}
