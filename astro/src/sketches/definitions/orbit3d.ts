import p5 from "p5"

/** WEBGL orbit of boxes and spheres with soft lighting. */
export function mount(container: HTMLElement): () => void {
    let observer: ResizeObserver | null = null

    const instance = new p5(sketch => {
        const fit = () => {
            const width = Math.max(1, Math.floor(container.clientWidth))
            const height = Math.max(1, Math.floor(container.clientHeight))
            sketch.resizeCanvas(width, height)
        }

        sketch.setup = () => {
            sketch.createCanvas(1, 1, sketch.WEBGL)
            sketch.pixelDensity(Math.min(2, window.devicePixelRatio || 1))
            fit()
            observer = new ResizeObserver(() => fit())
            observer.observe(container)
        }

        sketch.draw = () => {
            const { width, height } = sketch
            const time = sketch.millis() / 1000
            const size = Math.min(width, height)

            sketch.background(12, 16, 24)
            sketch.noStroke()

            sketch.ambientLight(40, 48, 64)
            sketch.directionalLight(255, 220, 200, 0.4, 0.5, -1)
            sketch.pointLight(80, 170, 255, -size * 0.3, -size * 0.2, size * 0.4)

            sketch.rotateX(time * 0.35)
            sketch.rotateY(time * 0.55)

            const ring = size * 0.22
            for (let i = 0; i < 8; i++) {
                const angle = (sketch.TWO_PI * i) / 8 + time * 0.4
                sketch.push()
                sketch.translate(Math.cos(angle) * ring, Math.sin(angle * 1.2) * ring * 0.35, Math.sin(angle) * ring)
                sketch.rotateX(angle)
                sketch.rotateZ(time + i)
                sketch.ambientMaterial(i % 2 === 0 ? sketch.color(232, 110, 70) : sketch.color(80, 160, 210))
                if (i % 2 === 0) {
                    sketch.box(size * 0.07)
                } else {
                    sketch.sphere(size * 0.045, 18, 12)
                }
                sketch.pop()
            }

            sketch.push()
            sketch.rotateY(-time * 0.8)
            sketch.stroke(255, 255, 255, 40)
            sketch.strokeWeight(1)
            sketch.noFill()
            sketch.sphere(size * 0.16, 18, 12)
            sketch.pop()

            sketch.push()
            sketch.noStroke()
            sketch.emissiveMaterial(255, 190, 120)
            sketch.sphere(size * 0.035, 16, 12)
            sketch.pop()
        }
    }, container)

    return () => {
        observer?.disconnect()
        instance.remove()
    }
}
