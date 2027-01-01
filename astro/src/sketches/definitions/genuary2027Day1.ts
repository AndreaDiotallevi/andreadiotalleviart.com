import p5 from "p5"

type Layer = {
    /** Circles along one edge of the grid. */
    count: number
    /** Circle diameter as a fraction of cell size. */
    diameterRatio: number
    hue: number
    saturation: number
    brightness: number
    alpha: number
}

type Focus = { col: number; row: number }

/** Fixed yellow / red / blue palette; geometry varies per seed. */
const PALETTE = [
    { hue: 55, saturation: 85, brightness: 95 },
    { hue: 8, saturation: 82, brightness: 88 },
    { hue: 220, saturation: 70, brightness: 78 },
    { hue: 50, saturation: 80, brightness: 92 },
    { hue: 355, saturation: 78, brightness: 86 },
] as const

const SKETCH_SLUG = "genuary2027Day1"
const HOLD_SAVE_MS = 550

/** Genuary 2027 Day 1 — stacked circle grids pinned at random foci. */
export function mount(container: HTMLElement): () => void {
    let observer: ResizeObserver | null = null

    const outlinePoints = 28
    const maxOutlineWobble = 1.12
    const borderRatio = 0.035
    const alpha = 0.86

    const instance = new p5(sketch => {
        let seed = 0
        let gridCount = 12
        let focusCount = 3
        let gridScaleStep = 0.015
        let baseDiameterRatio = 0.54
        let diameterStep = 0.005
        let layers: Layer[] = []
        let foci: Focus[] = []
        /** Per grid point: how many layers to draw (n or n+1). */
        let pointDepth: Uint8Array = new Uint8Array(0)
        /** Base stack depth n; some points use n+1. */
        let stackBase = 3

        let pressStartedAt = 0
        let holdTimer: ReturnType<typeof setTimeout> | null = null
        let holdSaved = false
        let ignoreNextClick = false

        const fit = () => {
            const width = Math.max(1, Math.floor(container.clientWidth))
            const height = Math.max(1, Math.floor(container.clientHeight))
            sketch.resizeCanvas(width, height)
            sketch.redraw()
        }

        const clearHoldTimer = () => {
            if (holdTimer !== null) {
                clearTimeout(holdTimer)
                holdTimer = null
            }
        }

        const buildVariation = () => {
            // Fresh run seed on each generation; kept for display / filename.
            seed = Math.floor(Math.random() * 1_000_000_000)
            sketch.randomSeed(seed)
            sketch.noiseSeed(seed)

            // Skew toward fewer points (bigger circles): 4–14, mostly low.
            gridCount = Math.floor(4 + Math.pow(sketch.random(), 2.4) * 11)
            focusCount = Math.floor(sketch.random(2, Math.min(6, gridCount + 1)))
            gridScaleStep = sketch.random(0.008, 0.025)
            // Slightly larger discs when the grid is sparse.
            const diameterMin = gridCount <= 7 ? 0.52 : 0.48
            const diameterMax = gridCount <= 7 ? 0.64 : 0.58
            baseDiameterRatio = sketch.random(diameterMin, diameterMax)
            diameterStep = sketch.random(0.003, 0.008)

            // 3–5 geometric layers; colours sampled with replacement + shuffled
            // so stacks can read "red red yellow" etc.
            const layerTotal = Math.floor(sketch.random(3, 6))
            const colourOrder = Array.from({ length: layerTotal }, () => {
                return PALETTE[Math.floor(sketch.random(PALETTE.length))]
            })
            for (let i = colourOrder.length - 1; i > 0; i--) {
                const j = Math.floor(sketch.random(i + 1))
                const tmp = colourOrder[i]
                colourOrder[i] = colourOrder[j]
                colourOrder[j] = tmp
            }

            layers = colourOrder.map((swatch, index) => ({
                count: gridCount,
                diameterRatio: baseDiameterRatio + index * diameterStep,
                hue: swatch.hue,
                saturation: swatch.saturation,
                brightness: swatch.brightness,
                alpha,
            }))

            // Most points draw n layers; some draw n+1 (capped at layerTotal).
            stackBase = Math.max(2, layerTotal - 1)
            if (layerTotal > 3 && sketch.random() < 0.45) {
                stackBase = layerTotal - 2
            }
            pointDepth = new Uint8Array(gridCount * gridCount)
            for (let row = 0; row < gridCount; row++) {
                for (let col = 0; col < gridCount; col++) {
                    const extra = sketch.random() < 0.42 ? 1 : 0
                    pointDepth[row * gridCount + col] = Math.min(
                        layerTotal,
                        stackBase + extra,
                    )
                }
            }

            foci = pickFoci(gridCount)
        }

        const pickFoci = (count: number): Focus[] => {
            const picked: Focus[] = []
            const used = new Set<string>()
            const maxFoci = Math.min(focusCount, count * count)

            while (picked.length < maxFoci) {
                const col = Math.floor(sketch.random(count))
                const row = Math.floor(sketch.random(count))
                const key = `${col}:${row}`
                if (used.has(key)) continue
                used.add(key)
                picked.push({ col, row })
            }

            return picked
        }

        const nearestFocus = (col: number, row: number): Focus => {
            let best = foci[0]
            let bestDist = Number.POSITIVE_INFINITY

            for (const focus of foci) {
                const dist =
                    (focus.col - col) * (focus.col - col) +
                    (focus.row - row) * (focus.row - row)
                if (dist < bestDist) {
                    bestDist = dist
                    best = focus
                }
            }

            return best
        }

        /** Imperfect, unique "hand-painted" disc for each grid point. */
        const drawPaintedCircle = (
            cx: number,
            cy: number,
            diameter: number,
            seedX: number,
            seedY: number,
            seedZ: number,
        ) => {
            const baseRadius = diameter / 2
            sketch.beginShape()
            for (let i = 0; i <= outlinePoints; i++) {
                const t = i / outlinePoints
                const angle = t * sketch.TWO_PI
                const n = sketch.noise(
                    seedX + Math.cos(angle) * 0.55,
                    seedY + Math.sin(angle) * 0.55,
                    seedZ,
                )
                const wobble = sketch.map(n, 0, 1, 0.86, maxOutlineWobble)
                const radius = baseRadius * wobble
                sketch.curveVertex(
                    cx + Math.cos(angle) * radius,
                    cy + Math.sin(angle) * radius,
                )
            }
            sketch.endShape(sketch.CLOSE)
        }

        const layerScale = (layerIndex: number) => {
            const gridNoise = sketch.noise(layerIndex * 0.37, 11.3)
            return (
                1 +
                layerIndex *
                    gridScaleStep *
                    sketch.map(gridNoise, 0, 1, 0.85, 1.15)
            )
        }

        const drawLayer = (
            layer: Layer,
            layerIndex: number,
            originX: number,
            originY: number,
            cellX: number,
            cellY: number,
            maxScale: number,
        ) => {
            const circleNoise = sketch.noise(layerIndex * 0.41, 22.7)
            const scale = layerScale(layerIndex) / maxScale
            const diameterRatio =
                layer.diameterRatio *
                sketch.map(circleNoise, 0, 1, 0.97, 1.03)
            const diameter = Math.min(cellX, cellY) * diameterRatio

            sketch.fill(
                layer.hue,
                layer.saturation,
                layer.brightness,
                layer.alpha,
            )

            for (let row = 0; row < layer.count; row++) {
                for (let col = 0; col < layer.count; col++) {
                    // Depth d draws the d largest layers (highest indices).
                    const depth = pointDepth[row * gridCount + col] ?? layers.length
                    if (layerIndex < layers.length - depth) continue

                    const focus = nearestFocus(col, row)
                    const baseX = originX + col * cellX
                    const baseY = originY + row * cellY
                    const focusX = originX + focus.col * cellX
                    const focusY = originY + focus.row * cellY

                    // Pin at foci: all layers share that point.
                    // Away from the focus, slight scale creates visible diffs.
                    const x = focusX + (baseX - focusX) * scale
                    const y = focusY + (baseY - focusY) * scale

                    drawPaintedCircle(
                        x,
                        y,
                        diameter,
                        col * 1.7 + 10,
                        row * 1.7 + 20,
                        layerIndex * 3.1 + 5,
                    )
                }
            }
        }

        const drawSeedLabel = () => {
            const label = `seed ${seed}  ·  ${gridCount}×${gridCount}  ·  foci ${foci.length}  ·  layers ${stackBase}/${stackBase + 1} of ${layers.length}  ·  scale ${gridScaleStep.toFixed(3)}  ·  dia ${baseDiameterRatio.toFixed(3)}`
            const pad = 10
            sketch.push()
            sketch.textAlign(sketch.LEFT, sketch.TOP)
            sketch.textSize(
                Math.max(11, Math.min(sketch.width, sketch.height) * 0.018),
            )
            sketch.noStroke()
            sketch.fill(0, 0, 100, 0.72)
            const tw = sketch.textWidth(label)
            sketch.rect(
                pad - 4,
                pad - 4,
                tw + 8,
                sketch.textAscent() + sketch.textDescent() + 6,
                4,
            )
            sketch.fill(0, 0, 20, 0.9)
            sketch.text(label, pad, pad)
            sketch.pop()
        }

        const saveSketchImage = () => {
            const filename = [
                SKETCH_SLUG,
                `${sketch.width}x${sketch.height}`,
                `seed${seed}`,
                `grid${gridCount}`,
                `foci${foci.length}`,
                `stack${stackBase}to${Math.min(layers.length, stackBase + 1)}of${layers.length}`,
                `scale${gridScaleStep.toFixed(3)}`,
                `dia${baseDiameterRatio.toFixed(3)}`,
                `dstep${diameterStep.toFixed(3)}`,
            ].join("_")

            sketch.saveCanvas(filename, "png")
        }

        const regenerate = () => {
            buildVariation()
            sketch.redraw()
        }

        const onPressStart = () => {
            pressStartedAt = performance.now()
            holdSaved = false
            clearHoldTimer()
            holdTimer = setTimeout(() => {
                holdSaved = true
                ignoreNextClick = true
                saveSketchImage()
            }, HOLD_SAVE_MS)
        }

        const onPressEnd = () => {
            clearHoldTimer()
            const elapsed = performance.now() - pressStartedAt
            if (holdSaved) return
            if (ignoreNextClick) {
                ignoreNextClick = false
                return
            }
            if (elapsed < HOLD_SAVE_MS) {
                regenerate()
            }
        }

        const onPointerLeave = () => {
            // Leaving mid-hold cancels save and does not reseed.
            clearHoldTimer()
        }

        sketch.setup = () => {
            sketch.createCanvas(1, 1)
            sketch.pixelDensity(Math.min(2, window.devicePixelRatio || 1))
            sketch.colorMode(sketch.HSB, 360, 100, 100, 1)
            sketch.noStroke()
            sketch.noLoop()
            buildVariation()
            fit()
            observer = new ResizeObserver(() => fit())
            observer.observe(container)

            const canvas = sketch.canvas as HTMLCanvasElement
            canvas.style.touchAction = "none"
            canvas.style.cursor = "pointer"
            canvas.addEventListener("pointerdown", onPressStart)
            canvas.addEventListener("pointerup", onPressEnd)
            canvas.addEventListener("pointercancel", clearHoldTimer)
            canvas.addEventListener("pointerleave", onPointerLeave)
        }

        sketch.draw = () => {
            const { width, height } = sketch
            const divisions = Math.max(1, gridCount - 1)
            const border = Math.min(width, height) * borderRatio
            const approxCell =
                (Math.min(width, height) - border * 2) / divisions
            const maxDiameterRatio = Math.max(
                ...layers.map(layer => layer.diameterRatio),
            )
            const radiusPad =
                approxCell * maxDiameterRatio * 0.5 * maxOutlineWobble * 1.03
            const inset = border + radiusPad
            const baseExtentX = Math.max(1, width - inset * 2)
            const baseExtentY = Math.max(1, height - inset * 2)
            const cellX = baseExtentX / divisions
            const cellY = baseExtentY / divisions
            const maxScale = Math.max(
                ...layers.map((_, index) => layerScale(index)),
            )

            sketch.background(0, 0, 100)

            // Biggest discs first, then progressively smaller on top.
            for (let i = layers.length - 1; i >= 0; i--) {
                drawLayer(
                    layers[i],
                    i,
                    inset,
                    inset,
                    cellX,
                    cellY,
                    maxScale,
                )
            }

            drawSeedLabel()
        }
    }, container)

    return () => {
        observer?.disconnect()
        instance.remove()
    }
}
