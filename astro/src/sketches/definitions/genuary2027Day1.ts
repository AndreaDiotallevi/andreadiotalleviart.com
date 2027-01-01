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
            diameterRatio: 0.44,
            hue: 28,
            saturation: 22,
            brightness: 94,
            alpha: 0.92,
        },
        {
            cols: 10,
            diameterRatio: 0.435,
            hue: 18,
            saturation: 58,
            brightness: 86,
            alpha: 0.9,
        },
        {
            cols: 16,
            diameterRatio: 0.43,
            hue: 8,
            saturation: 64,
            brightness: 82,
            alpha: 0.88,
        },
        {
            cols: 28,
            diameterRatio: 0.425,
            hue: 205,
            saturation: 48,
            brightness: 72,
            alpha: 0.86,
        },
        {
            cols: 48,
            diameterRatio: 0.42,
            hue: 350,
            saturation: 42,
            brightness: 78,
            alpha: 0.84,
        },
    ]

    const instance = new p5(sketch => {
        const fit = () => {
            const width = Math.max(1, Math.floor(container.clientWidth))
            const height = Math.max(1, Math.floor(container.clientHeight))
            sketch.resizeCanvas(width, height)
            sketch.redraw()
        }

        const drawGrid = (layer: Layer, layerIndex: number) => {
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
                    const n = sketch.noise(
                        col * 0.18,
                        row * 0.18,
                        layerIndex * 0.37,
                    )
                    const spacing = cell * sketch.map(n, 0, 1, 0.96, 1.04)

                    sketch.circle(
                        offsetX + col * spacing,
                        offsetY + row * spacing,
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
            sketch.noiseSeed(2027)
            fit()
            observer = new ResizeObserver(() => fit())
            observer.observe(container)
        }

        sketch.draw = () => {
            sketch.background(0, 0, 100)
            for (let i = 0; i < layers.length; i++) {
                drawGrid(layers[i], i)
            }
        }
    }, container)

    return () => {
        observer?.disconnect()
        instance.remove()
    }
}
