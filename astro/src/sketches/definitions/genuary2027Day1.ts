import p5 from "p5"

type Layer = {
    /** Circles along one edge of the grid (6 => 6×6 points). */
    count: number
    /** Circle diameter as a fraction of cell size. */
    diameterRatio: number
    hue: number
    saturation: number
    brightness: number
    alpha: number
}

/** Genuary 2027 Day 1 — stacked circle grids expanding from top-left. */
export function mount(container: HTMLElement): () => void {
    let observer: ResizeObserver | null = null

    // Start from the base 6×6, then each layer grows only slightly.
    // Drawn back-to-front: biggest first, smallest on top.
    // Yellow / red / blue only.
    const layers: Layer[] = [
        {
            count: 12,
            diameterRatio: 0.54,
            hue: 55,
            saturation: 85,
            brightness: 95,
            alpha: 0.86,
        },
        {
            count: 12,
            diameterRatio: 0.545,
            hue: 8,
            saturation: 82,
            brightness: 88,
            alpha: 0.86,
        },
        {
            count: 12,
            diameterRatio: 0.55,
            hue: 220,
            saturation: 70,
            brightness: 78,
            alpha: 0.86,
        },
        {
            count: 12,
            diameterRatio: 0.555,
            hue: 50,
            saturation: 80,
            brightness: 92,
            alpha: 0.86,
        },
        {
            count: 12,
            diameterRatio: 0.56,
            hue: 355,
            saturation: 78,
            brightness: 86,
            alpha: 0.86,
        },
    ]

    // Each step makes the grid extent only slightly larger than the base.
    const gridScaleStep = 0.015
    const outlinePoints = 28
    const maxOutlineWobble = 1.12
    const borderRatio = 0.035

    const instance = new p5(sketch => {
        const fit = () => {
            const width = Math.max(1, Math.floor(container.clientWidth))
            const height = Math.max(1, Math.floor(container.clientHeight))
            sketch.resizeCanvas(width, height)
            sketch.redraw()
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
            baseExtentX: number,
            baseExtentY: number,
            maxScale: number,
        ) => {
            const circleNoise = sketch.noise(layerIndex * 0.41, 22.7)
            const scale = layerScale(layerIndex) / maxScale
            const diameterRatio =
                layer.diameterRatio *
                sketch.map(circleNoise, 0, 1, 0.97, 1.03)

            const extentX = baseExtentX * scale
            const extentY = baseExtentY * scale
            const cellX = extentX / (layer.count - 1 || 1)
            const cellY = extentY / (layer.count - 1 || 1)
            const diameter = Math.min(cellX, cellY) * diameterRatio

            sketch.fill(
                layer.hue,
                layer.saturation,
                layer.brightness,
                layer.alpha,
            )

            for (let row = 0; row < layer.count; row++) {
                for (let col = 0; col < layer.count; col++) {
                    drawPaintedCircle(
                        originX + col * cellX,
                        originY + row * cellY,
                        diameter,
                        col * 1.7 + 10,
                        row * 1.7 + 20,
                        layerIndex * 3.1 + 5,
                    )
                }
            }
        }

        sketch.setup = () => {
            sketch.createCanvas(1, 1)
            sketch.pixelDensity(Math.min(2, window.devicePixelRatio || 1))
            sketch.colorMode(sketch.HSB, 360, 100, 100, 1)
            sketch.noStroke()
            sketch.noLoop()
            sketch.noiseSeed(2027)
            fit()
            observer = new ResizeObserver(() => fit())
            observer.observe(container)
        }

        sketch.draw = () => {
            const { width, height } = sketch
            const divisions = layers[0].count - 1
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
            const maxScale = Math.max(
                ...layers.map((_, index) => layerScale(index)),
            )

            sketch.background(0, 0, 100)

            // Biggest grid/circles first, then progressively smaller on top.
            for (let i = layers.length - 1; i >= 0; i--) {
                drawLayer(
                    layers[i],
                    i,
                    inset,
                    inset,
                    baseExtentX,
                    baseExtentY,
                    maxScale,
                )
            }
        }
    }, container)

    return () => {
        observer?.disconnect()
        instance.remove()
    }
}
