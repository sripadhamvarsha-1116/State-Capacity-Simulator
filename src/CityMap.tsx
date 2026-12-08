import { useEffect, useRef, useState, type PointerEvent, type WheelEvent } from 'react'

import type { CitySceneController } from '../app.js'

const MIN_ZOOM = 0.65
const MAX_ZOOM = 2.6
const ZOOM_STEP = 0.15
const DRAG_THRESHOLD = 5

export default function CityMap({ housesDestroyed, flooded, groundCracked, taxRate, savings, serviceHappiness }: {
  housesDestroyed: boolean
  flooded: boolean
  groundCracked: boolean
  taxRate: number
  savings: readonly number[]
  serviceHappiness: number
}) {
  const viewportRef = useRef<HTMLElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const sceneRef = useRef<CitySceneController | null>(null)
  const dragRef = useRef<{ pointerId: number; x: number; y: number; moved: boolean } | null>(null)
  const latestEconomy = useRef({ taxRate, savings, serviceHappiness })
  const latestDisaster = useRef({ housesDestroyed, flooded, groundCracked })
  const [zoom, setZoom] = useState(1)
  const [sceneReady, setSceneReady] = useState(false)
  const [dragging, setDragging] = useState(false)

  useEffect(() => {
    const viewport = viewportRef.current
    const canvas = canvasRef.current
    if (!viewport || !canvas) return

    let cancelled = false
    let controller: CitySceneController | null = null
    void import('../app.js').then(({ setupCityScene }) => {
      if (cancelled) return null
      return setupCityScene(viewport, canvas, () => {
        if (!cancelled) setSceneReady(true)
      })
    }).then((scene) => {
      if (!scene) return
      if (cancelled) {
        scene.dispose()
        return
      }
      controller = scene
      sceneRef.current = scene
      scene.setZoom(zoom)
      const economy = latestEconomy.current
      scene.setEconomy(economy.taxRate, economy.savings)
      scene.setServiceHappiness(economy.serviceHappiness)
      const disaster = latestDisaster.current
      scene.setDisasterCount(disaster.groundCracked ? 3 : disaster.flooded ? 2 : disaster.housesDestroyed ? 1 : 0)
      setSceneReady(true)
    }).catch((error: unknown) => {
      if (!cancelled) console.error('Unable to load the city map.', error)
    })

    return () => {
      cancelled = true
      controller?.dispose()
      sceneRef.current = null
    }
  }, [])

  useEffect(() => {
    latestEconomy.current = { taxRate, savings, serviceHappiness }
    sceneRef.current?.setEconomy(taxRate, savings)
    sceneRef.current?.setServiceHappiness(serviceHappiness)
  }, [taxRate, savings, serviceHappiness])

  useEffect(() => {
    latestDisaster.current = { housesDestroyed, flooded, groundCracked }
    sceneRef.current?.setDisasterCount(groundCracked ? 3 : flooded ? 2 : housesDestroyed ? 1 : 0)
  }, [housesDestroyed, flooded, groundCracked])

  const applyZoom = (nextZoom: number) => {
    const boundedZoom = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, nextZoom))
    setZoom(boundedZoom)
    sceneRef.current?.clearHouseHover()
    sceneRef.current?.setZoom(boundedZoom)
  }

  const handleKeyDown = (event: React.KeyboardEvent<HTMLElement>) => {
    if (event.key === '+' || event.key === '=') {
      event.preventDefault()
      applyZoom(zoom + ZOOM_STEP)
    } else if (event.key === '-') {
      event.preventDefault()
      applyZoom(zoom - ZOOM_STEP)
    } else if (event.key === '0') {
      event.preventDefault()
      applyZoom(1)
    }
  }

  const handlePointerDown = (event: PointerEvent<HTMLElement>) => {
    if (event.button !== 0 || event.target !== canvasRef.current) return
    dragRef.current = { pointerId: event.pointerId, x: event.clientX, y: event.clientY, moved: false }
    event.currentTarget.setPointerCapture(event.pointerId)
  }

  const handlePointerMove = (event: PointerEvent<HTMLElement>) => {
    const drag = dragRef.current
    if (!drag) {
      if (event.pointerType !== 'touch' && event.target === canvasRef.current) {
        sceneRef.current?.hoverHouseAt(event.clientX, event.clientY)
      } else {
        sceneRef.current?.clearHouseHover()
      }
      return
    }
    if (drag.pointerId !== event.pointerId) return
    const deltaX = event.clientX - drag.x
    const deltaY = event.clientY - drag.y
    if (!drag.moved && Math.hypot(deltaX, deltaY) < DRAG_THRESHOLD) return
    if (!drag.moved) {
      drag.moved = true
      setDragging(true)
      sceneRef.current?.clearHouseHover()
    }
    drag.x = event.clientX
    drag.y = event.clientY
    const { width, height } = event.currentTarget.getBoundingClientRect()
    sceneRef.current?.panByPixels(deltaX, deltaY, width, height)
  }

  const stopDragging = (event: PointerEvent<HTMLElement>) => {
    const drag = dragRef.current
    if (!drag || drag.pointerId !== event.pointerId) return
    dragRef.current = null
    setDragging(false)
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId)
    }
  }

  useEffect(() => {
    const viewport = viewportRef.current
    if (!viewport) return
    const handleNativeWheel = (event: globalThis.WheelEvent) => {
      event.preventDefault()
      const direction = event.deltaY < 0 ? 1 : -1
      applyZoom(zoom + direction * ZOOM_STEP)
    }
    viewport.addEventListener('wheel', handleNativeWheel, { passive: false })
    return () => viewport.removeEventListener('wheel', handleNativeWheel)
  }, [zoom])

  return <main className="relative flex min-h-0 flex-1 flex-col overflow-hidden bg-[#8fb6a0]">
    <section
      ref={viewportRef}
      aria-label="Zoomable isometric capital city map"
      aria-busy={!sceneReady}
      tabIndex={0}
      onKeyDown={handleKeyDown}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerLeave={() => sceneRef.current?.clearHouseHover()}
      onPointerUp={stopDragging}
      onPointerCancel={stopDragging}
      className={`relative min-h-0 flex-1 touch-none overflow-hidden outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#ffe18a] ${dragging ? 'cursor-grabbing' : 'cursor-grab'}`}
    >
      <canvas ref={canvasRef} className="absolute inset-0 size-full" aria-label="Isometric view of State CapaCity" role="img" />

      <div className="city-map-callout pointer-events-none absolute left-4 top-4 px-4 py-3 sm:left-6 sm:top-6">
        <p className="text-[10px] font-bold tracking-[.2em] text-[#ffd465] uppercase">Capital district</p>
        <h2 className="mt-0.5 font-game text-xl text-[#fff3dd] sm:text-2xl">State CapaCity</h2>
        <p className="mt-0.5 text-[10px] tracking-[.12em] text-[#e2dbc5] uppercase">Central province · 01</p>
      </div>

      <div className="absolute right-4 top-4 flex flex-col items-center gap-2 rounded-xl border border-[#e7d49e]/55 bg-[#20271f]/90 p-2 text-[#fff4d4] shadow-xl backdrop-blur-sm sm:right-6 sm:top-6">
        <button type="button" aria-label="Zoom in" title="Zoom in" onClick={() => applyZoom(zoom + ZOOM_STEP)} disabled={zoom >= MAX_ZOOM} className="grid size-10 place-items-center rounded-lg border border-[#bca96d]/60 bg-linear-to-b from-[#5a6047] to-[#353b2e] font-game text-2xl leading-none hover:border-[#ffe18a] disabled:opacity-40">+</button>
        <label className="flex h-28 flex-col items-center justify-center gap-2" title="Map zoom level">
          <span className="text-[9px] font-bold tracking-wider">{Math.round(zoom * 100)}%</span>
          <input
            aria-label="Map zoom"
            type="range"
            min={MIN_ZOOM * 100}
            max={MAX_ZOOM * 100}
            step="5"
            value={Math.round(zoom * 100)}
            onChange={(event) => applyZoom(Number(event.target.value) / 100)}
            className="h-16 w-5 cursor-pointer accent-[#f0ce76] [writing-mode:vertical-lr] [direction:rtl]"
          />
        </label>
        <button type="button" aria-label="Zoom out" title="Zoom out" onClick={() => applyZoom(zoom - ZOOM_STEP)} disabled={zoom <= MIN_ZOOM} className="grid size-10 place-items-center rounded-lg border border-[#bca96d]/60 bg-linear-to-b from-[#5a6047] to-[#353b2e] font-game text-2xl leading-none hover:border-[#ffe18a] disabled:opacity-40">−</button>
        <button type="button" aria-label="Reset map zoom" title="Reset zoom (0)" onClick={() => applyZoom(1)} className="rounded-md px-2 py-1 text-[9px] font-bold tracking-wider text-[#e9d99f] hover:bg-white/10">RESET</button>
      </div>

      <div className="pointer-events-none absolute bottom-4 left-4 flex items-center gap-2 rounded-full border border-white/30 bg-[#1d3028]/75 px-3 py-2 text-[10px] text-[#f3efdc] shadow backdrop-blur-sm sm:bottom-6 sm:left-6">
        <span className="size-2 rounded-full bg-[#a9cf83] shadow-[0_0_8px_#b4d588]" />
        <span>Government quarter</span>
        <span className="mx-1 h-3 w-px bg-white/25" />
        <span>Drag to pan · scroll to zoom · +/- keys · 0 to reset</span>
      </div>

      {!sceneReady && <div role="status" className="absolute inset-x-24 top-1/2 -translate-y-1/2 text-center font-display text-lg text-[#23382e]">Preparing the city map…</div>}
    </section>
  </main>
}
