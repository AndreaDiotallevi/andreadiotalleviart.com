import p5 from "p5"

type Layer = {
    /** Circles along one edge of the grid (6 => 6×6 points). */
    count: number
    /** Circle diameter as a fraction of cell size. */
    diameterRatio: number
    hue: number
    saturation: number
    brightness: number
}

/** Genuary 2027 Day 1 — stacked circle grids, largest drawn first. */
export function mount(container: HTMLElement): () => void {
    let observer: ResizeObserver | null = null

    // Start from the base 6×6, then each layer grows only slightly.
    // Drawn back-to-front: biggest first, smallest on top (no transparency).
    const layers: Layer[] = [
        {
            count: 6,
            diameterRatio: 0.42,
            hue: 350,
            saturation: 42,
            brightness: 78,
        },
        {
            count: 6,
            diameterRatio: 0.44,
            hue: 205,
            saturation: 48,
            brightness: 72,
        },
        {
            count: 6,
            diameterRatio: 0.46,
            hue: 8,
            saturation: 64,
            brightness: 82,
        },
        {
            count: 6,
            diameterRatio: 0.48,
            hue: 18,
            saturation: 58,
            brightness: 86,
        },
        {
            count: 6,
            diameterRatio: 0.5,
            hue: 28,
            saturation: 22,
            brightness: 94,
        },
    ]

    // Each step makes the grid extent slightly larger than the base.
    const gridScaleStep = 0.04

    const instance = new p5(sketch => {
        const fit = () => {
            const width = Math.max(1, Math.floor(container.clientWidth))
            const height = Math.max(1, Math.floor(container.clientHeight))
            sketch.resizeCanvas(width, height)
            sketch.redraw()
        }

        const drawLayer = (layer: Layer, scale: number) => {
            const { width, height } = sketch
            const baseExtent = Math.min(width, height) * 0.86
            const extent = baseExtent * scale
            const originX = (width - extent) / 2
            const originY = (height - extent) / 2
            const cell = extent / (layer.count - 1 || 1)
            const diameter = cell * layer.diameterRatio

            sketch.fill(layer.hue, layer.saturation, layer.brightness)

            for (let row = 0; row < layer.count; row++) {
                for (let col = 0; col < layer.count; col++) {
                    sketch.circle(
                        originX + col * cell,
                        originY + row * cell,
                        diameter,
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
            fit()
            observer = new ResizeObserver(() => fit())
            observer.observe(container)
        }

        sketch.draw = () => {
            sketch.background(0, 0, 100)

            // Biggest grid/circles first, then progressively smaller on top.
            for (let i = layers.length - 1; i >= 0; i--) {
                const scale = 1 + i * gridScaleStep
                drawLayer(layers[i], scale)
            }
        }
    }, container)

    return () => {
        observer?.disconnect()
        instance.remove()
    }
}
