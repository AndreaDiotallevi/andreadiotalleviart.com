import p5 from "p5"

/** Recursive branching fractal tree that sways over time. */
export function mount(container: HTMLElement): () => void {
    let observer: ResizeObserver | null = null

    const instance = new p5(sketch => {
        const fit = () => {
            const width = Math.max(1, Math.floor(container.clientWidth))
            const height = Math.max(1, Math.floor(container.clientHeight))
            sketch.resizeCanvas(width, height)
        }

        const branch = (
            length: number,
            depth: number,
            maxDepth: number,
            time: number,
        ) => {
            if (depth > maxDepth || length < 2) return

            const t = depth / maxDepth
            sketch.stroke(
                180 + t * 60,
                90 + t * 100,
                70 + (1 - t) * 110,
                220 - t * 80,
            )
            sketch.strokeWeight(Math.max(0.6, (1 - t) * 5))
            sketch.line(0, 0, 0, -length)
            sketch.translate(0, -length)

            const sway = Math.sin(time * 1.2 + depth * 0.7) * 0.12
            const spread = sketch.PI / 5.5 + Math.sin(time * 0.4 + depth) * 0.08

            sketch.push()
            sketch.rotate(spread + sway)
            branch(length * 0.68, depth + 1, maxDepth, time)
            sketch.pop()

            sketch.push()
            sketch.rotate(-spread + sway * 0.7)
            branch(length * 0.64, depth + 1, maxDepth, time)
            sketch.pop()

            if (depth > 2) {
                sketch.push()
                sketch.rotate(sway * 0.4)
                branch(length * 0.5, depth + 2, maxDepth, time)
                sketch.pop()
            }
        }

        sketch.setup = () => {
            sketch.createCanvas(1, 1)
            sketch.pixelDensity(Math.min(2, window.devicePixelRatio || 1))
            fit()
            observer = new ResizeObserver(() => fit())
            observer.observe(container)
        }

        sketch.draw = () => {
            const { width, height } = sketch
            const time = sketch.millis() / 1000
            const size = Math.min(width, height)
            const maxDepth = size < 220 ? 7 : 9

            sketch.background(10, 14, 22)
            sketch.translate(width / 2, height * 0.92)
            branch(size * 0.22, 0, maxDepth, time)
        }
    }, container)

    return () => {
        observer?.disconnect()
        instance.remove()
    }
}
