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

/** Fixed yellow / red / blue palette; geometry varies per seed. */
const PALETTE: readonly Swatch[] = [
    { hue: 55, saturation: 85, brightness: 95 },
    { hue: 8, saturation: 82, brightness: 88 },
    { hue: 220, saturation: 70, brightness: 78 },
    { hue: 50, saturation: 80, brightness: 92 },
    { hue: 355, saturation: 78, brightness: 86 },
]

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
        let randomSeedValue = 0
        let noiseSeedValue = 0
        let gridCount = 12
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

            // Bias params so focus pins + homothety "gravity" read clearly
            // more often (gaussian toward those sweet spots).
            const gauss = (mean: number, sd: number, min: number, max: number) =>
                sketch.constrain(sketch.randomGaussian(mean, sd), min, max)

            // Mid grids: enough points to show the fan, not so dense it muddies.
            gridCount = Math.floor(gauss(8.2, 2.0, 5, 13))

            // Few foci (often 1–2) so each pin and its Voronoi pull stay obvious.
            focusCount = Math.round(gauss(1.85, 0.75, 1, 3))
            focusCount = Math.min(
                focusCount,
                gridCount + 1,
                PALETTE.length,
            )

            // Stronger per-layer scale step ⇒ clearer collapse toward foci.
            gridScaleStep = gauss(0.048, 0.016, 0.022, 0.085)

            // Neighbour pack: prefer gaps/kiss so layer offsets stay visible;
            // heavy overlap less often.
            const packRoll = sketch.random()
            let outerDiameterRatio = 0.7
            if (packRoll < 0.1) {
                outerDiameterRatio = sketch.random(1.05, 1.22)
            } else if (packRoll < 0.28) {
                outerDiameterRatio = sketch.random(0.9, 1.04)
            } else if (packRoll < 0.72) {
                outerDiameterRatio = gauss(0.72, 0.08, 0.58, 0.88)
            } else {
                outerDiameterRatio = gauss(0.52, 0.06, 0.42, 0.62)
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
                    const dominant = nearestFocus(col, row).colour
                    pointStacks.push({
                        depth,
                        colours: buildPointColours(depth, dominant),
                    })
                }
            }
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

            const pickCoord = () => {
                // Bias toward edges/corners so the fan spans more of the grid.
                if (sketch.random() < 0.62) {
                    const edge = Math.floor(sketch.random(4))
                    const along = Math.floor(sketch.random(count))
                    const inset = Math.floor(
                        sketch.constrain(
                            sketch.randomGaussian(0.15 * count, 0.12 * count),
                            0,
                            Math.max(0, count - 1),
                        ),
                    )
                    if (edge === 0) return { col: inset, row: along }
                    if (edge === 1) return { col: count - 1 - inset, row: along }
                    if (edge === 2) return { col: along, row: inset }
                    return { col: along, row: count - 1 - inset }
                }
                return {
                    col: Math.floor(sketch.random(count)),
                    row: Math.floor(sketch.random(count)),
                }
            }

            while (picked.length < maxFoci) {
                const { col, row } = pickCoord()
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

        const drawGeometricLayer = (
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
                diameterRatios[layerIndex] *
                sketch.map(circleNoise, 0, 1, 0.97, 1.03)
            const diameter = Math.min(cellX, cellY) * diameterRatio

            for (let row = 0; row < gridCount; row++) {
                for (let col = 0; col < gridCount; col++) {
                    const stack = pointStacks[row * gridCount + col]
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

        const metaEl = () =>
            document.querySelector<HTMLElement>("[data-sketch-meta]")

        const updateSeedMeta = () => {
            const el = metaEl()
            if (!el) return
            el.textContent = `random seed ${randomSeedValue}  ·  noise seed ${noiseSeedValue}  ·  ${gridCount}×${gridCount}  ·  foci ${foci.length}  ·  layers ${stackBase}/${stackBase + 1} of ${maxLayers}  ·  scale ${gridScaleStep.toFixed(3)}  ·  dia ${baseDiameterRatio.toFixed(3)}`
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
            const maxScale = Math.max(
                ...diameterRatios.map((_, index) => layerScale(index)),
            )

            sketch.background(0, 0, 100)

            // Biggest discs first, then progressively smaller on top.
            // Each point supplies its own colour for that geometric step.
            for (let i = maxLayers - 1; i >= 0; i--) {
                drawGeometricLayer(i, inset, inset, cellX, cellY, maxScale)
            }
        }
    }, container)

    return () => {
        const el = document.querySelector<HTMLElement>("[data-sketch-meta]")
        if (el) el.textContent = ""
        observer?.disconnect()
        instance.remove()
    }
}
