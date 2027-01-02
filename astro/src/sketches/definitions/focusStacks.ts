import p5 from "p5"
import {
    readSketchUrlParams,
    writeSketchUrlParams,
    SKETCH_EXPORT_EVENT,
    type SketchExportDetail,
} from "../urlParams"

type Swatch = {
    hue: number
    saturation: number
    brightness: number
}

type Focus = {
    col: number
    row: number
    /** Palette colour that dominates this focus's Voronoi cell. */
    colour: Swatch
}

/** Per-point stack: own depth and colour order. */
type PointStack = {
    /** How many discs at this point (n or n+1). */
    depth: number
    /**
     * Colours for this point's discs, mapped onto the `depth` largest
     * geometric layers. Index 0 = smallest of those, last = largest/back.
     */
    colours: Swatch[]
}

/** Core yellow / red / blue palette (also used for focus dominants). */
const PALETTE: readonly Swatch[] = [
    { hue: 55, saturation: 85, brightness: 95 },
    { hue: 8, saturation: 82, brightness: 88 },
    { hue: 220, saturation: 70, brightness: 78 },
    { hue: 50, saturation: 80, brightness: 92 },
    { hue: 355, saturation: 78, brightness: 86 },
]

/** Accent hues — sampled rarely into stacks, never as focus dominants. */
const RARE_PINK: Swatch = { hue: 330, saturation: 72, brightness: 94 }
const RARE_GREEN: Swatch = { hue: 145, saturation: 62, brightness: 72 }

const SKETCH_SLUG = "focusStacks"
const HOLD_SAVE_MS = 550

/** Focus Stacks — stacked circle grids pinned at random foci. */
export function mount(container: HTMLElement): () => void {
    let observer: ResizeObserver | null = null
    let onExportRequest: ((event: Event) => void) | null = null

    const outlinePoints = 28
    const maxOutlineWobble = 1.12
    const borderRatio = 0.045
    const alpha = 0.84

    const instance = new p5(sketch => {
        let randomSeedValue = 0
        let noiseSeedValue = 0
        /**
         * Point count on the shorter grid axis. Cols/rows are chosen from the
         * seeds only; canvas size only scales/letterboxes the same lattice.
         */
        let shortCount = 12
        let gridCols = 12
        let gridRows = 12
        let focusCount = 3
        let gridScaleStep = 0.015
        let baseDiameterRatio = 0.54
        let diameterStep = 0.005
        /** Shared geometric layer count (diameters / homothety steps). */
        let maxLayers = 5
        /** Base stack depth n; each point uses n or n+1. */
        let stackBase = 3
        let diameterRatios: number[] = []
        let pointStacks: PointStack[] = []
        let foci: Focus[] = []
        /** When set (from URL `w`/`h`), live canvas uses this fixed size. */
        let fixedWidth: number | null = null
        let fixedHeight: number | null = null
        let exporting = false

        let pressStartedAt = 0
        let holdTimer: ReturnType<typeof setTimeout> | null = null
        let holdSaved = false
        let ignoreNextClick = false

        const syncUrlParams = () => {
            writeSketchUrlParams({
                rand: randomSeedValue,
                noise: noiseSeedValue,
                w: fixedWidth,
                h: fixedHeight,
            })
        }

        const fit = () => {
            if (exporting) return
            if (fixedWidth != null && fixedHeight != null) {
                sketch.resizeCanvas(fixedWidth, fixedHeight)
            } else {
                const width = Math.max(1, Math.floor(container.clientWidth))
                const height = Math.max(1, Math.floor(container.clientHeight))
                sketch.resizeCanvas(width, height)
            }
            sketch.redraw()
            updateSeedMeta()
        }

        const clearHoldTimer = () => {
            if (holdTimer !== null) {
                clearTimeout(holdTimer)
                holdTimer = null
            }
        }

        /**
         * Bias toward a focus's dominant colour; other palette hues
         * (including ones with no focus) still appear less often.
         */
        const pickSwatchBiased = (dominant: Swatch): Swatch => {
            if (sketch.random() < 0.58) return dominant
            const accentRoll = sketch.random()
            // Accents more often than before, still below core Y/R/B share.
            if (accentRoll < 0.08) return RARE_PINK
            if (accentRoll < 0.2) return RARE_GREEN
            return PALETTE[Math.floor(sketch.random(PALETTE.length))]
        }

        /** Per-point colour sequence, biased by nearest-focus dominant. */
        const buildPointColours = (
            depth: number,
            dominant: Swatch,
        ): Swatch[] => {
            const colours = Array.from({ length: depth }, () =>
                pickSwatchBiased(dominant),
            )
            for (let i = colours.length - 1; i > 0; i--) {
                const j = Math.floor(sketch.random(i + 1))
                const tmp = colours[i]
                colours[i] = colours[j]
                colours[j] = tmp
            }
            return colours
        }

        const rebuildLatticeContent = () => {
            // Deterministic lattice RNG from the run seed (independent of
            // how many randoms buildVariation already consumed).
            sketch.randomSeed(randomSeedValue ^ 0x9e3779b9)
            sketch.noiseSeed(noiseSeedValue)
            foci = pickFoci(gridCols, gridRows)
            rebuildPointStacks()
            sketch.randomSeed(randomSeedValue)
            sketch.noiseSeed(noiseSeedValue)
        }

        const applySeededVariation = (rand: number, noise: number) => {
            randomSeedValue = rand
            noiseSeedValue = noise
            sketch.randomSeed(randomSeedValue)
            sketch.noiseSeed(noiseSeedValue)

            // Grid topology from seeds only (not canvas size).
            // Short axis 4–11; long axis may add 0–5 extra points.
            shortCount = Math.floor(4 + Math.pow(sketch.random(), 2.5) * 8)
            const longCount =
                shortCount + Math.floor(Math.pow(sketch.random(), 2.2) * 6)
            if (sketch.random() < 0.5) {
                gridCols = longCount
                gridRows = shortCount
            } else {
                gridCols = shortCount
                gridRows = longCount
            }
            focusCount = Math.floor(
                sketch.random(2, Math.min(5, shortCount + 1)),
            )

            // Neighbour pack from the outermost disc (cell-relative).
            // Always leave a clear gap so stacks read individually.
            const packRoll = sketch.random()
            let outerDiameterRatio = 0.52
            if (packRoll < 0.22) {
                outerDiameterRatio = sketch.random(0.58, 0.68)
            } else if (packRoll < 0.58) {
                outerDiameterRatio = sketch.random(0.46, 0.58)
            } else {
                outerDiameterRatio = sketch.random(0.34, 0.46)
            }

            // Flow toward foci: stronger pull more often, but couple with more
            // layers so the stack still reads as one connected shape (not
            // a few separated rings).
            const flowRoll = sketch.random()
            let layerSpan = 0.14
            if (flowRoll < 0.38) {
                gridScaleStep = sketch.random(0.038, 0.072)
                maxLayers = Math.floor(sketch.random(6, 10))
                layerSpan = sketch.random(0.14, 0.28)
            } else if (flowRoll < 0.72) {
                gridScaleStep = sketch.random(0.022, 0.04)
                maxLayers = Math.floor(sketch.random(5, 8))
                layerSpan = sketch.random(0.1, 0.22)
            } else {
                gridScaleStep = sketch.random(0.012, 0.026)
                maxLayers = Math.floor(sketch.random(4, 7))
                layerSpan = sketch.random(0.08, 0.18)
            }

            baseDiameterRatio = Math.max(0.2, outerDiameterRatio - layerSpan)
            diameterStep =
                (outerDiameterRatio - baseDiameterRatio) /
                Math.max(1, maxLayers - 1)
            diameterRatios = Array.from(
                { length: maxLayers },
                (_, index) => baseDiameterRatio + index * diameterStep,
            )

            // Prefer drawing most layers so intermediates fill the morph.
            stackBase = Math.max(3, maxLayers - 1)
            if (maxLayers > 5 && sketch.random() < 0.3) {
                stackBase = maxLayers - 2
            }

            rebuildLatticeContent()
        }

        const buildVariation = (options?: { reseed?: boolean }) => {
            const params = readSketchUrlParams()
            if (params.w != null && params.h != null) {
                fixedWidth = params.w
                fixedHeight = params.h
            }

            const canReuseUrlSeeds =
                !options?.reseed &&
                params.rand != null &&
                params.noise != null

            if (canReuseUrlSeeds) {
                applySeededVariation(params.rand!, params.noise!)
            } else {
                // Fresh seeds; sometimes shared, often independent.
                const rand = Math.floor(Math.random() * 1_000_000_000)
                const noise =
                    Math.random() < 0.35
                        ? rand
                        : Math.floor(Math.random() * 1_000_000_000)
                applySeededVariation(rand, noise)
            }

            syncUrlParams()
        }

        const pickFoci = (cols: number, rows: number): Focus[] => {
            const picked: Focus[] = []
            const used = new Set<string>()
            const maxFoci = Math.min(
                focusCount,
                cols * rows,
                PALETTE.length,
            )

            // Shuffle palette so which colours get a focus varies per seed.
            const colourPool = [...PALETTE]
            for (let i = colourPool.length - 1; i > 0; i--) {
                const j = Math.floor(sketch.random(i + 1))
                const tmp = colourPool[i]
                colourPool[i] = colourPool[j]
                colourPool[j] = tmp
            }

            while (picked.length < maxFoci) {
                const col = Math.floor(sketch.random(cols))
                const row = Math.floor(sketch.random(rows))
                const key = `${col}:${row}`
                if (used.has(key)) continue
                used.add(key)
                picked.push({
                    col,
                    row,
                    colour: colourPool[picked.length],
                })
            }

            return picked
        }

        const rebuildPointStacks = () => {
            pointStacks = []
            for (let row = 0; row < gridRows; row++) {
                for (let col = 0; col < gridCols; col++) {
                    const extra = sketch.random() < 0.42 ? 1 : 0
                    const depth = Math.min(maxLayers, stackBase + extra)
                    const dominant = nearestFocus(col, row).colour
                    pointStacks.push({
                        depth,
                        colours: buildPointColours(depth, dominant),
                    })
                }
            }
        }

        /**
         * Fit the seed-fixed square-cell lattice into the canvas.
         * Does not change cols/rows/foci/stacks — only scale and centering.
         */
        const layoutLattice = (width: number, height: number) => {
            const maxDiameterRatio =
                diameterRatios.length > 0
                    ? Math.max(...diameterRatios)
                    : baseDiameterRatio
            const border = Math.min(width, height) * borderRatio
            const spanCols = Math.max(1, gridCols - 1)
            const spanRows = Math.max(1, gridRows - 1)
            // Reserve outline radius so discs stay inside the padded area.
            const radiusFactor = maxDiameterRatio * maxOutlineWobble * 1.03
            const cellW =
                Math.max(1, width - border * 2) / (spanCols + radiusFactor)
            const cellH =
                Math.max(1, height - border * 2) / (spanRows + radiusFactor)
            const cell = Math.min(cellW, cellH)
            const inset = border + cell * maxDiameterRatio * 0.5 * maxOutlineWobble * 1.03
            const extentX = Math.max(1, width - inset * 2)
            const extentY = Math.max(1, height - inset * 2)
            return { cell, inset, extentX, extentY }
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

        type WashSample = {
            r: number
            g: number
            b: number
            x: number
            y: number
        }

        const buildWashSamples = (
            originX: number,
            originY: number,
            cellX: number,
            cellY: number,
        ): WashSample[] => {
            const soft = 0.3
            return foci.map(focus => {
                const c = sketch.color(
                    focus.colour.hue,
                    focus.colour.saturation,
                    focus.colour.brightness,
                )
                const r = 255 - sketch.red(c)
                const g = 255 - sketch.green(c)
                const b = 255 - sketch.blue(c)
                return {
                    r: r * soft + 255 * (1 - soft),
                    g: g * soft + 255 * (1 - soft),
                    b: b * soft + 255 * (1 - soft),
                    x: originX + focus.col * cellX,
                    y: originY + focus.row * cellY,
                }
            })
        }

        const sampleWashRgb = (
            samples: WashSample[],
            x: number,
            y: number,
        ) => {
            let wr = 0
            let wg = 0
            let wb = 0
            let wSum = 0
            for (const sample of samples) {
                const dx = x - sample.x
                const dy = y - sample.y
                const w = 1 / (dx * dx + dy * dy + 1)
                wr += sample.r * w
                wg += sample.g * w
                wb += sample.b * w
                wSum += w
            }
            return { r: wr / wSum, g: wg / wSum, b: wb / wSum }
        }

        /* Homothety field lines — disabled for now; uncomment fn + call in draw to restore.
        const drawHomothetyFieldLines = (
            originX: number,
            originY: number,
            cellX: number,
            cellY: number,
        ) => {
            if (!foci.length) return

            const cell = Math.min(cellX, cellY)
            const weight = Math.max(1, cell * 0.016)

            sketch.push()
            sketch.strokeWeight(weight)
            sketch.strokeCap(sketch.ROUND)

            for (let row = 0; row < gridRows; row++) {
                for (let col = 0; col < gridCols; col++) {
                    const focus = nearestFocus(col, row)
                    if (focus.col === col && focus.row === row) continue

                    const baseX = originX + col * cellX
                    const baseY = originY + row * cellY
                    const focusX = originX + focus.col * cellX
                    const focusY = originY + focus.row * cellY
                    const dx = focusX - baseX
                    const dy = focusY - baseY
                    const len = Math.hypot(dx, dy) || 1
                    const ux = dx / len
                    const uy = dy / len

                    // Same bias as discs, but noise-stable across redraws.
                    const biasN = sketch.noise(col * 0.73, row * 0.81, 19.2)
                    let swatch: Swatch
                    if (biasN < 0.58) {
                        swatch = focus.colour
                    } else {
                        const accentN = sketch.noise(
                            col * 1.17,
                            row * 0.64,
                            27.5,
                        )
                        if (accentN < 0.08) swatch = RARE_PINK
                        else if (accentN < 0.2) swatch = RARE_GREEN
                        else {
                            const idx = Math.floor(
                                sketch.noise(col * 0.91, row * 1.03, 33.1) *
                                    PALETTE.length,
                            ) % PALETTE.length
                            swatch = PALETTE[idx]
                        }
                    }
                    sketch.stroke(
                        swatch.hue,
                        swatch.saturation,
                        swatch.brightness,
                        0.4,
                    )

                    // Per-line dash scale (not global per seed).
                    const lineDashN = sketch.noise(col * 0.53, row * 0.61, 41.2)
                    const lineGapN = sketch.noise(col * 0.47, row * 0.71, 52.8)
                    const lineDash = Math.max(
                        2,
                        cell * sketch.map(lineDashN, 0, 1, 0.045, 0.2),
                    )
                    const lineGap = Math.max(
                        2,
                        cell * sketch.map(lineGapN, 0, 1, 0.06, 0.22),
                    )

                    // Irregular dotted spoke: dashes, occasional gaps.
                    let d = 0
                    let stepIndex = 0
                    while (d < len) {
                        const jitter = sketch.map(
                            sketch.noise(
                                col * 0.37,
                                row * 0.41,
                                stepIndex * 0.55 + 3.2,
                            ),
                            0,
                            1,
                            0.82,
                            1.18,
                        )
                        const dash = lineDash * jitter
                        const gap =
                            lineGap *
                            sketch.map(
                                sketch.noise(
                                    col * 0.29,
                                    row * 0.33,
                                    stepIndex * 0.61 + 8.7,
                                ),
                                0,
                                1,
                                0.85,
                                1.2,
                            )

                        // Skip some dashes (and occasionally a longer break).
                        const skipRoll = sketch.noise(
                            col * 1.1 + 2,
                            row * 0.9 + 4,
                            stepIndex * 0.77 + 12,
                        )
                        if (skipRoll > 0.22) {
                            const d1 = Math.min(d + dash, len)
                            sketch.line(
                                baseX + ux * d,
                                baseY + uy * d,
                                baseX + ux * d1,
                                baseY + uy * d1,
                            )
                            d += dash + gap
                        } else if (skipRoll < 0.1) {
                            // Longer missing segment.
                            d +=
                                dash +
                                gap *
                                    sketch.map(skipRoll, 0, 0.1, 2.8, 1.6)
                        } else {
                            d += dash + gap
                        }
                        stepIndex++
                    }
                }
            }

            sketch.pop()
            sketch.noStroke()
        }
        */

        /**
         * One soft ground shadow per stack, cast away from the nearest focus
         * and tinted by the local invert wash (focus-aware light).
         */
        const drawFocusAwareGroundShadows = (
            originX: number,
            originY: number,
            cellX: number,
            cellY: number,
            maxScale: number,
            washSamples: WashSample[],
        ) => {
            if (!washSamples.length) return

            const bottomIndex = maxLayers - 1
            const circleNoise = sketch.noise(bottomIndex * 0.41, 22.7)
            const scale = layerScale(bottomIndex) / maxScale
            const diameter =
                Math.min(cellX, cellY) *
                diameterRatios[bottomIndex] *
                sketch.map(circleNoise, 0, 1, 0.97, 1.03)

            sketch.push()
            sketch.colorMode(sketch.RGB, 255, 255, 255, 1)
            for (let row = 0; row < gridRows; row++) {
                for (let col = 0; col < gridCols; col++) {
                    const focus = nearestFocus(col, row)
                    const baseX = originX + col * cellX
                    const baseY = originY + row * cellY
                    const focusX = originX + focus.col * cellX
                    const focusY = originY + focus.row * cellY
                    const x = focusX + (baseX - focusX) * scale
                    const y = focusY + (baseY - focusY) * scale

                    const awayX = baseX - focusX
                    const awayY = baseY - focusY
                    const awayLen = Math.hypot(awayX, awayY) || 1
                    const cast = diameter * 0.07
                    const sx = x + (awayX / awayLen) * cast
                    const sy = y + (awayY / awayLen) * cast
                    const wash = sampleWashRgb(washSamples, x, y)

                    sketch.fill(
                        wash.r * 0.45,
                        wash.g * 0.45,
                        wash.b * 0.45,
                        0.12,
                    )
                    // Soft blob under the whole stack.
                    drawPaintedCircle(
                        sx,
                        sy,
                        diameter * 1.06,
                        col * 2.1 + 70,
                        row * 2.1 + 80,
                        31.7,
                    )
                }
            }
            sketch.pop()
        }

        const drawGeometricLayer = (
            layerIndex: number,
            originX: number,
            originY: number,
            cell: number,
            maxScale: number,
        ) => {
            const circleNoise = sketch.noise(layerIndex * 0.41, 22.7)
            const scale = layerScale(layerIndex) / maxScale
            const diameterRatio =
                diameterRatios[layerIndex] *
                sketch.map(circleNoise, 0, 1, 0.97, 1.03)
            const diameter = cell * diameterRatio

            for (let row = 0; row < gridRows; row++) {
                for (let col = 0; col < gridCols; col++) {
                    const stack = pointStacks[row * gridCols + col]
                    const firstLayer = maxLayers - stack.depth
                    if (layerIndex < firstLayer) continue

                    const swatch = stack.colours[layerIndex - firstLayer]
                    sketch.fill(
                        swatch.hue,
                        swatch.saturation,
                        swatch.brightness,
                        alpha,
                    )

                    const focus = nearestFocus(col, row)
                    const baseX = originX + col * cell
                    const baseY = originY + row * cell
                    const focusX = originX + focus.col * cell
                    const focusY = originY + focus.row * cell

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

        const metaEl = () =>
            document.querySelector<HTMLElement>("[data-sketch-meta]")

        const updateSeedMeta = () => {
            const el = metaEl()
            if (!el) return
            el.textContent = `canvas ${sketch.width}×${sketch.height}  ·  random seed ${randomSeedValue}  ·  noise seed ${noiseSeedValue}  ·  ${gridCols}×${gridRows}  ·  short ${shortCount}  ·  foci ${foci.length}  ·  layers ${stackBase}/${stackBase + 1} of ${maxLayers}  ·  scale ${gridScaleStep.toFixed(3)}  ·  dia ${baseDiameterRatio.toFixed(3)}`

            const widthInput = document.querySelector<HTMLInputElement>(
                "[data-sketch-export-width]",
            )
            const heightInput = document.querySelector<HTMLInputElement>(
                "[data-sketch-export-height]",
            )
            if (widthInput && !widthInput.matches(":focus")) {
                widthInput.value = String(sketch.width)
            }
            if (heightInput && !heightInput.matches(":focus")) {
                heightInput.value = String(sketch.height)
            }
        }

        const saveSketchImage = () => {
            const filename = [
                SKETCH_SLUG,
                `${sketch.width}x${sketch.height}`,
                `rand${randomSeedValue}`,
                `noise${noiseSeedValue}`,
                `grid${gridCols}x${gridRows}`,
                `short${shortCount}`,
                `foci${foci.length}`,
                `stack${stackBase}to${Math.min(maxLayers, stackBase + 1)}of${maxLayers}`,
                `scale${gridScaleStep.toFixed(3)}`,
                `dia${baseDiameterRatio.toFixed(3)}`,
                `dstep${diameterStep.toFixed(3)}`,
            ].join("_")

            sketch.saveCanvas(filename, "png")
        }

        const exportAtSize = (width: number, height: number) => {
            const w = Math.max(1, Math.floor(width))
            const h = Math.max(1, Math.floor(height))
            const canvas = sketch.canvas as HTMLCanvasElement
            const prevVisibility = canvas.style.visibility
            const prevDensity = sketch.pixelDensity()
            exporting = true
            canvas.style.visibility = "hidden"
            try {
                // 1:1 pixels for predictable export files.
                sketch.pixelDensity(1)
                sketch.resizeCanvas(w, h)
                sketch.redraw()
                saveSketchImage()
            } finally {
                sketch.pixelDensity(prevDensity)
                exporting = false
                canvas.style.visibility = prevVisibility
                fit()
            }
        }

        onExportRequest = (event: Event) => {
            const detail = (event as CustomEvent<SketchExportDetail>).detail
            if (!detail?.width || !detail?.height) return
            exportAtSize(detail.width, detail.height)
        }

        const regenerate = () => {
            buildVariation({ reseed: true })
            fit()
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
            buildVariation({ reseed: false })
            fit()
            observer = new ResizeObserver(() => fit())
            observer.observe(container)
            if (onExportRequest) {
                window.addEventListener(SKETCH_EXPORT_EVENT, onExportRequest)
            }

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
            const { cell, inset, extentX, extentY } = layoutLattice(
                width,
                height,
            )
            const gridW = (gridCols - 1) * cell
            const gridH = (gridRows - 1) * cell
            const originX = inset + (extentX - gridW) * 0.5
            const originY = inset + (extentY - gridH) * 0.5
            const maxScale = Math.max(
                ...diameterRatios.map((_, index) => layerScale(index)),
            )

            const washSamples = buildWashSamples(
                originX,
                originY,
                cell,
                cell,
            )
            drawFocusInvertField(width, height, washSamples)
            // drawHomothetyFieldLines(originX, originY, cell, cell)
            drawFocusAwareGroundShadows(
                originX,
                originY,
                cell,
                cell,
                maxScale,
                washSamples,
            )

            // Biggest discs first, then progressively smaller on top.
            for (let i = maxLayers - 1; i >= 0; i--) {
                drawGeometricLayer(i, originX, originY, cell, maxScale)
            }
        }

        /**
         * Background wash from precomputed inverted focus samples.
         * Low-res buffer, scaled up for a smooth blend.
         */
        const drawFocusInvertField = (
            width: number,
            height: number,
            washSamples: WashSample[],
        ) => {
            if (!washSamples.length) {
                sketch.background(0, 0, 100)
                return
            }

            const scaleDown = 6
            const bw = Math.max(2, Math.ceil(width / scaleDown))
            const bh = Math.max(2, Math.ceil(height / scaleDown))
            const field = sketch.createGraphics(bw, bh)
            field.pixelDensity(1)
            field.loadPixels()

            const sx = width / bw
            const sy = height / bh
            for (let iy = 0; iy < bh; iy++) {
                const py = (iy + 0.5) * sy
                for (let ix = 0; ix < bw; ix++) {
                    const px = (ix + 0.5) * sx
                    const wash = sampleWashRgb(washSamples, px, py)
                    const i = (iy * bw + ix) * 4
                    field.pixels[i] = wash.r
                    field.pixels[i + 1] = wash.g
                    field.pixels[i + 2] = wash.b
                    field.pixels[i + 3] = 255
                }
            }
            field.updatePixels()

            sketch.push()
            sketch.imageMode(sketch.CORNER)
            sketch.image(field, 0, 0, width, height)
            sketch.pop()
            field.remove()
        }
    }, container)

    return () => {
        const el = document.querySelector<HTMLElement>("[data-sketch-meta]")
        if (el) el.textContent = ""
        observer?.disconnect()
        if (onExportRequest) {
            window.removeEventListener(SKETCH_EXPORT_EVENT, onExportRequest)
        }
        instance.remove()
    }
}
