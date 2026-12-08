import { useEffect, useRef, useState, type PointerEvent, type WheelEvent } from 'react'

import type { CitySceneController } from '../app.js'

const MIN_ZOOM = 0.65
const MAX_ZOOM = 2.6
const ZOOM_STEP = 0.15
const DRAG_THRESHOLD = 5
const KEY_PAN_SPEED = 650 // screen pixels per second
const PAN_KEYS: Record<string, [number, number]> = { w: [0, 1], a: [1, 0], s: [0, -1], d: [-1, 0] }

const isTypingTarget = (target: EventTarget | null) => {
  if (!(target instanceof HTMLElement)) return false
  if (target.isContentEditable) return true
  if (target instanceof HTMLTextAreaElement || target instanceof HTMLSelectElement) return true
  return target instanceof HTMLInputElement && !['range', 'checkbox', 'radio', 'button'].includes(target.type)
}

export default function CityMap({ housesDestroyed, flooded, groundCracked, taxRate, savings, serviceHappiness, services, policeOfficers, censusOfficials }: {
  housesDestroyed: boolean
  flooded: boolean
  groundCracked: boolean
  taxRate: number
  savings: readonly number[]
  serviceHappiness: number
  services: readonly string[]
  policeOfficers: number
  censusOfficials: number
}) {
  const viewportRef = useRef<HTMLElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const sceneRef = useRef<CitySceneController | null>(null)
  const dragRef = useRef<{ pointerId: number; x: number; y: number; moved: boolean } | null>(null)
  const latestEconomy = useRef({ taxRate, savings, serviceHappiness })
  const latestDisaster = useRef({ housesDestroyed, flooded, groundCracked })
  const latestServices = useRef(services)
  const latestStaff = useRef({ policeOfficers, censusOfficials })
  const [zoom, setZoom] = useState(1)
  const zoomRef = useRef(1)
  const [sceneReady, setSceneReady] = useState(false)
  const [dragging, setDragging] = useState(false)
  const [helpOpen, setHelpOpen] = useState(false)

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
      scene.setDisaster(latestDisaster.current.housesDestroyed, latestDisaster.current.flooded, latestDisaster.current.groundCracked)
      scene.setServices(latestServices.current)
      scene.setStaff(latestStaff.current.policeOfficers, latestStaff.current.censusOfficials)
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
    latestServices.current = services
    sceneRef.current?.setServices(services)
  }, [services])

  useEffect(() => {
    latestStaff.current = { policeOfficers, censusOfficials }
    sceneRef.current?.setStaff(policeOfficers, censusOfficials)
  }, [policeOfficers, censusOfficials])

  useEffect(() => {
    latestDisaster.current = { housesDestroyed, flooded, groundCracked }
    sceneRef.current?.setDisaster(housesDestroyed, flooded, groundCracked)
  }, [housesDestroyed, flooded, groundCracked])

  const applyZoom = (nextZoom: number) => {
    const boundedZoom = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, nextZoom))
    zoomRef.current = boundedZoom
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

  // WASD camera movement (plus I/O to zoom in/out): hold a key to pan smoothly; works anywhere on the page
  // except while typing in a text field or when a dialog is open.
  useEffect(() => {
    const held = new Set<string>()
    let frame = 0
    let last = 0

    const step = (now: number) => {
      const viewport = viewportRef.current
      const dt = last ? Math.min((now - last) / 1000, 0.05) : 0
      last = now
      let x = 0
      let y = 0
      held.forEach(key => { x += PAN_KEYS[key][0]; y += PAN_KEYS[key][1] })
      if (viewport && (x || y) && dt) {
        const length = Math.hypot(x, y)
        const distance = KEY_PAN_SPEED * dt
        const { width, height } = viewport.getBoundingClientRect()
        sceneRef.current?.panByPixels((x / length) * distance, (y / length) * distance, width, height)
      }
      frame = held.size ? requestAnimationFrame(step) : 0
      if (!frame) last = 0
    }

    const handleDown = (event: KeyboardEvent) => {
      const key = event.key.toLowerCase()
      const isZoomKey = key === 'i' || key === 'o'
      if (!(key in PAN_KEYS || isZoomKey) || event.metaKey || event.ctrlKey || event.altKey) return
      if (isTypingTarget(event.target) || document.querySelector('dialog[open]')) return
      event.preventDefault()
      if (isZoomKey) {
        applyZoom(zoomRef.current + (key === 'i' ? ZOOM_STEP : -ZOOM_STEP))
        return
      }
      if (held.has(key)) return
      held.add(key)
      sceneRef.current?.clearHouseHover()
      if (!frame) frame = requestAnimationFrame(step)
    }
    const handleUp = (event: KeyboardEvent) => { held.delete(event.key.toLowerCase()) }
    const releaseAll = () => held.clear()

    window.addEventListener('keydown', handleDown)
    window.addEventListener('keyup', handleUp)
    window.addEventListener('blur', releaseAll)
    return () => {
      window.removeEventListener('keydown', handleDown)
      window.removeEventListener('keyup', handleUp)
      window.removeEventListener('blur', releaseAll)
      cancelAnimationFrame(frame)
    }
  }, [])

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

      <div className="city-map-callout pointer-events-none absolute left-4 top-4 z-30 px-4 py-3 sm:left-6 sm:top-6">
        <p className="text-[10px] font-bold tracking-[.2em] text-[#ffd465] uppercase">Capital district</p>
        <h2 className="mt-0.5 font-game text-xl text-[#fff3dd] sm:text-2xl">State CapaCity</h2>
        <p className="mt-0.5 text-[10px] tracking-[.12em] text-[#e2dbc5] uppercase">Central province · 01</p>
      </div>

      <div className="absolute right-4 top-4 z-30 flex flex-col items-center gap-1 rounded-lg border border-[#e7d49e]/55 bg-[#20271f]/90 p-1 text-[#fff4d4] shadow-xl backdrop-blur-sm sm:right-6 sm:top-6">
        <button type="button" aria-label="Zoom in" title="Zoom in" onClick={() => applyZoom(zoom + ZOOM_STEP)} disabled={zoom >= MAX_ZOOM} className="grid size-7 place-items-center rounded-md border border-[#bca96d]/60 bg-linear-to-b from-[#5a6047] to-[#353b2e] font-game text-base leading-none hover:border-[#ffe18a] disabled:opacity-40">+</button>
        <label className="flex h-20 flex-col items-center justify-center gap-1" title="Map zoom level">
          <span className="text-[9px] font-bold tracking-wider">{Math.round(zoom * 100)}%</span>
          <input
            aria-label="Map zoom"
            type="range"
            min={MIN_ZOOM * 100}
            max={MAX_ZOOM * 100}
            step="5"
            value={Math.round(zoom * 100)}
            onChange={(event) => applyZoom(Number(event.target.value) / 100)}
            className="h-12 w-4 cursor-pointer accent-[#f0ce76] [writing-mode:vertical-lr] [direction:rtl]"
          />
        </label>
        <button type="button" aria-label="Zoom out" title="Zoom out" onClick={() => applyZoom(zoom - ZOOM_STEP)} disabled={zoom <= MIN_ZOOM} className="grid size-7 place-items-center rounded-md border border-[#bca96d]/60 bg-linear-to-b from-[#5a6047] to-[#353b2e] font-game text-base leading-none hover:border-[#ffe18a] disabled:opacity-40">−</button>
        <button type="button" aria-label="Reset map zoom" title="Reset zoom (0)" onClick={() => applyZoom(1)} className="rounded px-1 py-0.5 text-[8px] font-bold tracking-wider text-[#e9d99f] hover:bg-white/10">RESET</button>
      </div>

      <div className="absolute bottom-4 left-4 z-30 sm:bottom-6 sm:left-6">
        {helpOpen && <div id="map-controls-help" role="dialog" aria-label="Map controls" className="city-map-callout absolute bottom-12 left-0 w-64 px-4 py-3 text-sm text-[#fff3dd]">
          <p className="font-game text-base text-[#ffd465]">Controls</p>
          <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1.5">
            {[
              ['W A S D', 'Move around the map'],
              ['Drag', 'Move around the map'],
              ['I / O', 'Zoom in / out'],
              ['Scroll', 'Zoom in / out'],
              ['0', 'Reset zoom'],
              ['Hover', 'See a house’s happiness and savings'],
            ].map(([keys, action]) => <div key={keys} className="contents">
              <dt><kbd className="rounded border border-[#bca96d]/70 bg-[#353b2e] px-1.5 py-0.5 font-sans font-semibold text-[11px] text-[#ffebba]">{keys}</kbd></dt>
              <dd className="text-[#e6eed8]">{action}</dd>
            </div>)}
          </dl>
        </div>}
        <button type="button" aria-label="Show controls" aria-expanded={helpOpen} aria-controls="map-controls-help" title="Controls" onClick={() => setHelpOpen(open => !open)} className="grid size-9 place-items-center rounded-full border border-[#e7d49e]/60 bg-[#20271f]/90 font-game text-lg text-[#ffe18a] shadow-lg backdrop-blur-sm hover:border-[#ffe18a]">?</button>
      </div>

      {!sceneReady && <div role="status" className="absolute inset-x-24 top-1/2 -translate-y-1/2 text-center font-game text-lg text-[#23382e]">Preparing the city map…</div>}
    </section>
  </main>
}
