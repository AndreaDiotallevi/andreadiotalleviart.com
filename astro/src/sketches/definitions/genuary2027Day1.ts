import p5 from "p5"

type Layer = {
    cols: number
    diameterRatio: number
    hue: number
    saturation: number
    brightness: number
    alpha: number
}

/** Genuary 2027 Day 1 — layered circle grids with shifting size and colour. */
export function mount(container: HTMLElement): () => void {
    let observer: ResizeObserver | null = null

    const layers: Layer[] = [
        {
            cols: 6,
            diameterRatio: 0.52,
            hue: 210,
            saturation: 18,
            brightness: 92,
            alpha: 0.55,
        },
        {
            cols: 10,
            diameterRatio: 0.48,
            hue: 345,
            saturation: 55,
            brightness: 78,
            alpha: 0.4,
        },
        {
            cols: 16,
            diameterRatio: 0.44,
            hue: 28,
            saturation: 70,
            brightness: 88,
            alpha: 0.35,
        },
        {
            cols: 28,
            diameterRatio: 0.4,
            hue: 165,
            saturation: 45,
            brightness: 70,
            alpha: 0.28,
        },
        {
            cols: 48,
            diameterRatio: 0.36,
            hue: 255,
            saturation: 35,
            brightness: 60,
            alpha: 0.22,
        },
    ]

    const instance = new p5(sketch => {
        const fit = () => {
            const width = Math.max(1, Math.floor(container.clientWidth))
            const height = Math.max(1, Math.floor(container.clientHeight))
            sketch.resizeCanvas(width, height)
            sketch.redraw()
        }

        const drawGrid = (layer: Layer) => {
            const { width, height } = sketch
            const cell = Math.min(width, height) / layer.cols
            const diameter = cell * layer.diameterRatio
            const cols = Math.ceil(width / cell)
            const rows = Math.ceil(height / cell)
            const offsetX = (width - cols * cell) / 2 + cell / 2
            const offsetY = (height - rows * cell) / 2 + cell / 2

            sketch.fill(
                layer.hue,
                layer.saturation,
                layer.brightness,
                layer.alpha,
            )

            for (let row = 0; row < rows; row++) {
                for (let col = 0; col < cols; col++) {
                    sketch.circle(
                        offsetX + col * cell,
                        offsetY + row * cell,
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
            for (const layer of layers) {
                drawGrid(layer)
            }
        }
    }, container)

    return () => {
        observer?.disconnect()
        instance.remove()
    }
}
