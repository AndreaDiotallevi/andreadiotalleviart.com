import p5 from "p5"

type Layer = {
    cols: number
    diameterRatio: number
    hue: number
    saturation: number
    brightness: number
    alpha: number
}

/** Genuary 2027 Day 1 — recursive circle grids with shifting size and colour. */
export function mount(container: HTMLElement): () => void {
    let observer: ResizeObserver | null = null

    // Mostly warm; one cool accent at palette index 3.
    const palette: Layer[] = [
        {
            cols: 6,
            diameterRatio: 0.44,
            hue: 28,
            saturation: 22,
            brightness: 94,
            alpha: 0.92,
        },
        {
            cols: 2,
            diameterRatio: 0.435,
            hue: 18,
            saturation: 58,
            brightness: 86,
            alpha: 0.9,
        },
        {
            cols: 2,
            diameterRatio: 0.43,
            hue: 8,
            saturation: 64,
            brightness: 82,
            alpha: 0.88,
        },
        {
            cols: 2,
            diameterRatio: 0.425,
            hue: 205,
            saturation: 48,
            brightness: 72,
            alpha: 0.86,
        },
        {
            cols: 2,
            diameterRatio: 0.42,
            hue: 350,
            saturation: 42,
            brightness: 78,
            alpha: 0.84,
        },
    ]

    const maxDepth = palette.length - 1
    const minDiameter = 8

    const instance = new p5(sketch => {
        const fit = () => {
            const width = Math.max(1, Math.floor(container.clientWidth))
            const height = Math.max(1, Math.floor(container.clientHeight))
            sketch.resizeCanvas(width, height)
            sketch.redraw()
        }

        const drawGrid = (
            originX: number,
            originY: number,
            extent: number,
            depth: number,
        ) => {
            const layer = palette[depth]
            const cell = extent / layer.cols
            const diameter = cell * layer.diameterRatio

            if (diameter < minDiameter) return

            sketch.fill(
                layer.hue,
                layer.saturation,
                layer.brightness,
                layer.alpha,
            )

            for (let row = 0; row < layer.cols; row++) {
                for (let col = 0; col < layer.cols; col++) {
                    const n = sketch.noise(
                        col * 0.18 + depth * 0.5,
                        row * 0.18 + depth * 0.5,
                        depth * 0.37,
                    )
                    const spacing = cell * sketch.map(n, 0, 1, 0.97, 1.03)
                    const x = originX + col * spacing + spacing / 2
                    const y = originY + row * spacing + spacing / 2

                    sketch.circle(x, y, diameter)

                    if (depth < maxDepth) {
                        const childExtent = diameter * 0.9
                        drawGrid(
                            x - childExtent / 2,
                            y - childExtent / 2,
                            childExtent,
                            depth + 1,
                        )
                    }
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
            const extent = Math.min(width, height)
            const originX = (width - extent) / 2
            const originY = (height - extent) / 2

            sketch.background(0, 0, 100)
            drawGrid(originX, originY, extent, 0)
        }
    }, container)

    return () => {
        observer?.disconnect()
        instance.remove()
    }
}
