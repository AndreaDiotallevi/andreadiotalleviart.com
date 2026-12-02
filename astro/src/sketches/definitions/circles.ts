import p5 from "p5"

/** Two circles orbiting a dark square. */
export function mount(container: HTMLElement): () => void {
    let observer: ResizeObserver | null = null

    const instance = new p5(sketch => {
        const fit = () => {
            const width = Math.max(1, Math.floor(container.clientWidth))
            const height = Math.max(1, Math.floor(container.clientHeight))
            sketch.resizeCanvas(width, height)
        }

        sketch.setup = () => {
            sketch.createCanvas(1, 1)
            sketch.pixelDensity(Math.min(2, window.devicePixelRatio || 1))
            sketch.noStroke()
            fit()
            observer = new ResizeObserver(() => fit())
            observer.observe(container)
        }

        sketch.draw = () => {
            const { width, height } = sketch
            const time = sketch.millis() / 1000
            const centerX = width / 2
            const centerY = height / 2
            const orbit = Math.min(width, height) * 0.22

            sketch.background(12, 16, 24)

            sketch.fill(232, 84, 48)
            sketch.circle(
                centerX + Math.cos(time) * orbit,
                centerY + Math.sin(time) * orbit,
                Math.min(width, height) * 0.2,
            )

            sketch.fill(70, 140, 190)
            sketch.circle(
                centerX + Math.cos(-time * 1.4) * orbit * 0.55,
                centerY + Math.sin(-time * 1.4) * orbit * 0.55,
                Math.min(width, height) * 0.12,
            )
        }
    }, container)

    return () => {
        observer?.disconnect()
        instance.remove()
    }
}
