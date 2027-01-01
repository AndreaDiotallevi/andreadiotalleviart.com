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

/** Saved snapshot of Genuary 2027 Day 1 (2027-01-01 15:15 Europe/Rome). */
export function mount(container: HTMLElement): () => void {
    let observer: ResizeObserver | null = null

    // Start from the base 6×6, then each layer grows only slightly.
    // Drawn back-to-front: biggest first, smallest on top.
    // Yellow / red / blue only.
    const layers: Layer[] = [
        {
            count: 6,
            diameterRatio: 0.44,
            hue: 55,
            saturation: 85,
            brightness: 95,
            alpha: 0.96,
        },
        {
            count: 6,
            diameterRatio: 0.445,
            hue: 8,
            saturation: 82,
            brightness: 88,
            alpha: 0.96,
        },
        {
            count: 6,
            diameterRatio: 0.45,
            hue: 220,
            saturation: 70,
            brightness: 78,
            alpha: 0.96,
        },
        {
            count: 6,
            diameterRatio: 0.455,
            hue: 50,
            saturation: 80,
            brightness: 92,
            alpha: 0.96,
        },
        {
            count: 6,
            diameterRatio: 0.46,
            hue: 355,
            saturation: 78,
            brightness: 86,
            alpha: 0.96,
        },
    ]

    // Each step makes the grid extent only slightly larger than the base.
    const gridScaleStep = 0.015
    const marginRatio = 0.06
    const outlinePoints = 28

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
                const wobble = sketch.map(n, 0, 1, 0.86, 1.12)
                const radius = baseRadius * wobble
                sketch.curveVertex(
                    cx + Math.cos(angle) * radius,
                    cy + Math.sin(angle) * radius,
                )
            }
            sketch.endShape(sketch.CLOSE)
        }

        const drawLayer = (layer: Layer, scale: number, layerIndex: number) => {
            const { width, height } = sketch
            const margin = Math.min(width, height) * marginRatio
            // Fixed top-left origin so growth expands toward bottom-right.
            const originX = margin
            const originY = margin
            const baseExtent = Math.min(width, height) - margin * 2
            const extent = baseExtent * scale
            const cell = extent / (layer.count - 1 || 1)
            const diameter = cell * layer.diameterRatio

            sketch.fill(
                layer.hue,
                layer.saturation,
                layer.brightness,
                layer.alpha,
            )

            for (let row = 0; row < layer.count; row++) {
                for (let col = 0; col < layer.count; col++) {
                    drawPaintedCircle(
                        originX + col * cell,
                        originY + row * cell,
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
            sketch.background(0, 0, 100)

            // Biggest grid/circles first, then progressively smaller on top.
            for (let i = layers.length - 1; i >= 0; i--) {
                const scale = 1 + i * gridScaleStep
                drawLayer(layers[i], scale, i)
            }
        }
    }, container)

    return () => {
        observer?.disconnect()
        instance.remove()
    }
}
