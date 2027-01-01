import p5 from "p5"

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

    const outlinePoints = 28
    const bgOutlinePoints = 14
    const maxOutlineWobble = 1.12
    const borderRatio = 0.035
    const alpha = 0.86
    const bgAlpha = 0.3

    const instance = new p5(sketch => {
        let randomSeedValue = 0
        let noiseSeedValue = 0
        let gridCount = 12
        let bgGridCount = 28
        let focusCount = 3
        let gridScaleStep = 0.015
        let baseDiameterRatio = 0.54
        let diameterStep = 0.005
        /** Shared geometric layer count (diameters / homothety steps). */
        let maxLayers = 5
        let bgMaxLayers = 2
        /** Base stack depth n; each point uses n or n+1. */
        let stackBase = 3
        let diameterRatios: number[] = []
        let bgDiameterRatios: number[] = []
        let pointStacks: PointStack[] = []
        let bgPointStacks: PointStack[] = []
        let foci: Focus[] = []
        let bgFoci: Focus[] = []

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

        const buildVariation = () => {
            // Fresh seeds each generation; sometimes shared, often independent.
            randomSeedValue = Math.floor(Math.random() * 1_000_000_000)
            noiseSeedValue =
                Math.random() < 0.35
                    ? randomSeedValue
                    : Math.floor(Math.random() * 1_000_000_000)
            sketch.randomSeed(randomSeedValue)
            sketch.noiseSeed(noiseSeedValue)

            // Skew toward fewer points (bigger circles): 4–14, mostly low.
            gridCount = Math.floor(4 + Math.pow(sketch.random(), 2.4) * 11)
            focusCount = Math.floor(sketch.random(2, Math.min(6, gridCount + 1)))
            gridScaleStep = sketch.random(0.008, 0.025)
            // Neighbour pack from the outermost disc (cell-relative).
            const packRoll = sketch.random()
            let outerDiameterRatio = 0.7
            if (packRoll < 0.18) {
                outerDiameterRatio = sketch.random(1.05, 1.28)
            } else if (packRoll < 0.4) {
                outerDiameterRatio = sketch.random(0.9, 1.04)
            } else if (packRoll < 0.7) {
                outerDiameterRatio = sketch.random(0.62, 0.86)
            } else {
                outerDiameterRatio = sketch.random(0.48, 0.64)
            }

            // Stacked discs with a mild first→last size span (pulled back
            // from the stronger contrast pass).
            maxLayers = Math.floor(sketch.random(3, 7))
            const layerSpan = sketch.random(0.08, 0.22)
            baseDiameterRatio = Math.max(0.2, outerDiameterRatio - layerSpan)
            diameterStep =
                (outerDiameterRatio - baseDiameterRatio) /
                Math.max(1, maxLayers - 1)
            diameterRatios = Array.from(
                { length: maxLayers },
                (_, index) => baseDiameterRatio + index * diameterStep,
            )

            stackBase = Math.max(2, maxLayers - 1)
            if (maxLayers > 3 && sketch.random() < 0.45) {
                stackBase = maxLayers - 2
            }

            // Each focus claims one unique palette colour as dominant;
            // leftover hues have no home region.
            foci = pickFoci(gridCount)

            pointStacks = []
            for (let row = 0; row < gridCount; row++) {
                for (let col = 0; col < gridCount; col++) {
                    const extra = sketch.random() < 0.42 ? 1 : 0
                    const depth = Math.min(maxLayers, stackBase + extra)
                    const dominant = nearestFocusIn(foci, col, row).colour
                    pointStacks.push({
                        depth,
                        colours: buildPointColours(depth, dominant),
                    })
                }
            }

            // Zoomed-out underpainting: denser grid, same foci (mapped), quieter.
            bgGridCount = Math.min(
                42,
                Math.max(
                    gridCount * 2 + 2,
                    Math.floor(gridCount * sketch.random(2.3, 3.5)),
                ),
            )
            bgFoci = mapFociToGrid(foci, gridCount, bgGridCount)
            bgMaxLayers = sketch.random() < 0.55 ? 2 : 1
            const bgOuter = sketch.random(0.34, 0.52)
            const bgSpan =
                bgMaxLayers > 1 ? sketch.random(0.04, 0.1) : 0
            const bgBase = Math.max(0.18, bgOuter - bgSpan)
            const bgStep =
                bgMaxLayers > 1
                    ? (bgOuter - bgBase) / (bgMaxLayers - 1)
                    : 0
            bgDiameterRatios = Array.from(
                { length: bgMaxLayers },
                (_, index) => bgBase + index * bgStep,
            )
            bgPointStacks = []
            for (let row = 0; row < bgGridCount; row++) {
                for (let col = 0; col < bgGridCount; col++) {
                    const depth =
                        bgMaxLayers === 1
                            ? 1
                            : sketch.random() < 0.55
                              ? 2
                              : 1
                    const dominant = nearestFocusIn(bgFoci, col, row).colour
                    bgPointStacks.push({
                        depth,
                        colours: buildPointColours(depth, dominant),
                    })
                }
            }
        }

        const mapFociToGrid = (
            source: Focus[],
            fromCount: number,
            toCount: number,
        ): Focus[] => {
            const denom = Math.max(1, fromCount - 1)
            const mapped: Focus[] = []
            const used = new Set<string>()
            for (const focus of source) {
                let col = Math.round((focus.col / denom) * (toCount - 1))
                let row = Math.round((focus.row / denom) * (toCount - 1))
                col = sketch.constrain(col, 0, toCount - 1)
                row = sketch.constrain(row, 0, toCount - 1)
                let key = `${col}:${row}`
                // Nudge if two foci collapse onto the same bg cell.
                let guard = 0
                while (used.has(key) && guard < toCount * toCount) {
                    col = (col + 1) % toCount
                    key = `${col}:${row}`
                    guard++
                }
                used.add(key)
                mapped.push({ col, row, colour: focus.colour })
            }
            return mapped
        }

        const pickFoci = (count: number): Focus[] => {
            const picked: Focus[] = []
            const used = new Set<string>()
            const maxFoci = Math.min(
                focusCount,
                count * count,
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
                const col = Math.floor(sketch.random(count))
                const row = Math.floor(sketch.random(count))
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

        const nearestFocusIn = (
            focusList: Focus[],
            col: number,
            row: number,
        ): Focus => {
            let best = focusList[0]
            let bestDist = Number.POSITIVE_INFINITY

            for (const focus of focusList) {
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
            points: number = outlinePoints,
        ) => {
            const baseRadius = diameter / 2
            sketch.beginShape()
            for (let i = 0; i <= points; i++) {
                const t = i / points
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
            for (let row = 0; row < gridCount; row++) {
                for (let col = 0; col < gridCount; col++) {
                    const focus = nearestFocusIn(foci, col, row)
                    const baseX = originX + col * cellX
                    const baseY = originY + row * cellY
                    const focusX = originX + focus.col * cellX
                    const focusY = originY + focus.row * cellY
                    const x = focusX + (baseX - focusX) * scale
                    const y = focusY + (baseY - focusY) * scale

                    const awayX = baseX - focusX
                    const awayY = baseY - focusY
                    const awayLen = Math.hypot(awayX, awayY) || 1
                    const cast = diameter * 0.08
                    const sx = x + (awayX / awayLen) * cast
                    const sy = y + (awayY / awayLen) * cast
                    const wash = sampleWashRgb(washSamples, x, y)

                    sketch.fill(
                        wash.r * 0.45,
                        wash.g * 0.45,
                        wash.b * 0.45,
                        0.16,
                    )
                    // Slightly larger, softer blob under the whole stack.
                    drawPaintedCircle(
                        sx,
                        sy,
                        diameter * 1.12,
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
            cellX: number,
            cellY: number,
            maxScale: number,
            count: number,
            stacks: PointStack[],
            ratios: number[],
            layerCount: number,
            focusList: Focus[],
            fillAlpha: number,
            satScale: number,
            points: number,
            seedSalt: number,
        ) => {
            const circleNoise = sketch.noise(
                layerIndex * 0.41 + seedSalt,
                22.7,
            )
            const scale = layerScale(layerIndex) / maxScale
            const diameterRatio =
                ratios[layerIndex] *
                sketch.map(circleNoise, 0, 1, 0.97, 1.03)
            const diameter = Math.min(cellX, cellY) * diameterRatio

            for (let row = 0; row < count; row++) {
                for (let col = 0; col < count; col++) {
                    const stack = stacks[row * count + col]
                    const firstLayer = layerCount - stack.depth
                    if (layerIndex < firstLayer) continue

                    const swatch = stack.colours[layerIndex - firstLayer]
                    sketch.fill(
                        swatch.hue,
                        swatch.saturation * satScale,
                        swatch.brightness,
                        fillAlpha,
                    )

                    const focus = nearestFocusIn(focusList, col, row)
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
                        col * 1.7 + 10 + seedSalt,
                        row * 1.7 + 20 + seedSalt,
                        layerIndex * 3.1 + 5 + seedSalt,
                        points,
                    )
                }
            }
        }

        const metaEl = () =>
            document.querySelector<HTMLElement>("[data-sketch-meta]")

        const updateSeedMeta = () => {
            const el = metaEl()
            if (!el) return
            el.textContent = `random seed ${randomSeedValue}  ·  noise seed ${noiseSeedValue}  ·  ${gridCount}×${gridCount}  ·  bg ${bgGridCount}×${bgGridCount}  ·  foci ${foci.length}  ·  layers ${stackBase}/${stackBase + 1} of ${maxLayers}  ·  scale ${gridScaleStep.toFixed(3)}  ·  dia ${baseDiameterRatio.toFixed(3)}`
        }

        const saveSketchImage = () => {
            const filename = [
                SKETCH_SLUG,
                `${sketch.width}x${sketch.height}`,
                `rand${randomSeedValue}`,
                `noise${noiseSeedValue}`,
                `grid${gridCount}`,
                `foci${foci.length}`,
                `stack${stackBase}to${Math.min(maxLayers, stackBase + 1)}of${maxLayers}`,
                `scale${gridScaleStep.toFixed(3)}`,
                `dia${baseDiameterRatio.toFixed(3)}`,
                `dstep${diameterStep.toFixed(3)}`,
            ].join("_")

            sketch.saveCanvas(filename, "png")
        }

        const regenerate = () => {
            buildVariation()
            updateSeedMeta()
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
            updateSeedMeta()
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
            const bgDivisions = Math.max(1, bgGridCount - 1)
            const border = Math.min(width, height) * borderRatio
            const approxCell =
                (Math.min(width, height) - border * 2) / divisions
            const maxDiameterRatio = Math.max(...diameterRatios)
            const radiusPad =
                approxCell * maxDiameterRatio * 0.5 * maxOutlineWobble * 1.03
            const inset = border + radiusPad
            const baseExtentX = Math.max(1, width - inset * 2)
            const baseExtentY = Math.max(1, height - inset * 2)
            const cellX = baseExtentX / divisions
            const cellY = baseExtentY / divisions
            const bgCellX = baseExtentX / bgDivisions
            const bgCellY = baseExtentY / bgDivisions
            const maxScale = Math.max(
                ...diameterRatios.map((_, index) => layerScale(index)),
            )
            const bgMaxScale = Math.max(
                ...bgDiameterRatios.map((_, index) => layerScale(index)),
            )

            const washSamples = buildWashSamples(inset, inset, cellX, cellY)
            drawFocusInvertField(width, height, washSamples)

            // Underpainting: same gravity field, denser / quieter / zoomed-out.
            for (let i = bgMaxLayers - 1; i >= 0; i--) {
                drawGeometricLayer(
                    i,
                    inset,
                    inset,
                    bgCellX,
                    bgCellY,
                    bgMaxScale,
                    bgGridCount,
                    bgPointStacks,
                    bgDiameterRatios,
                    bgMaxLayers,
                    bgFoci,
                    bgAlpha,
                    0.55,
                    bgOutlinePoints,
                    100,
                )
            }

            drawFocusAwareGroundShadows(
                inset,
                inset,
                cellX,
                cellY,
                maxScale,
                washSamples,
            )

            // Biggest discs first, then progressively smaller on top.
            for (let i = maxLayers - 1; i >= 0; i--) {
                drawGeometricLayer(
                    i,
                    inset,
                    inset,
                    cellX,
                    cellY,
                    maxScale,
                    gridCount,
                    pointStacks,
                    diameterRatios,
                    maxLayers,
                    foci,
                    alpha,
                    1,
                    outlinePoints,
                    0,
                )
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
        instance.remove()
    }
}
