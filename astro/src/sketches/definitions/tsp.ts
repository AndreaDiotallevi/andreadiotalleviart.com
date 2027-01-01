import p5 from "p5"

type City = { x: number; y: number }

const distance = (a: City, b: City): number => {
    const dx = a.x - b.x
    const dy = a.y - b.y
    return Math.hypot(dx, dy)
}

const nearestNeighborTour = (cities: City[]): number[] => {
    if (cities.length === 0) return []

    const remaining = new Set(cities.map((_, i) => i))
    const tour = [0]
    remaining.delete(0)

    while (remaining.size) {
        const current = tour[tour.length - 1]
        let best = -1
        let bestDist = Number.POSITIVE_INFINITY
        for (const index of remaining) {
            const d = distance(cities[current], cities[index])
            if (d < bestDist) {
                bestDist = d
                best = index
            }
        }
        tour.push(best)
        remaining.delete(best)
    }

    return tour
}

const twoOpt = (cities: City[], tour: number[]): number[] => {
    const path = [...tour]
    let improved = true
    let guard = 0

    while (improved && guard < 40) {
        improved = false
        guard += 1
        for (let i = 1; i < path.length - 2; i++) {
            for (let k = i + 1; k < path.length - 1; k++) {
                const a = cities[path[i - 1]]
                const b = cities[path[i]]
                const c = cities[path[k]]
                const d = cities[path[k + 1]]
                const before = distance(a, b) + distance(c, d)
                const after = distance(a, c) + distance(b, d)
                if (after + 1e-6 < before) {
                    const reversed = path.slice(i, k + 1).reverse()
                    path.splice(i, reversed.length, ...reversed)
                    improved = true
                }
            }
        }
    }

    return path
}

/** Travelling salesman tour over drifting cities, redrawn with 2-opt polish. */
export function mount(container: HTMLElement): () => void {
    let observer: ResizeObserver | null = null
    let cities: City[] = []
    let tour: number[] = []
    let drawProgress = 0
    let nextReseed = 0

    const instance = new p5(sketch => {
        const seedCities = () => {
            const { width, height } = sketch
            const count = Math.max(10, Math.min(28, Math.floor((width * height) / 14000)))
            cities = Array.from({ length: count }, () => ({
                x: sketch.random(width * 0.1, width * 0.9),
                y: sketch.random(height * 0.12, height * 0.88),
            }))
            tour = twoOpt(cities, nearestNeighborTour(cities))
            drawProgress = 0
            nextReseed = sketch.millis() + 9000
        }

        const fit = () => {
            const width = Math.max(1, Math.floor(container.clientWidth))
            const height = Math.max(1, Math.floor(container.clientHeight))
            sketch.resizeCanvas(width, height)
            seedCities()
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
            sketch.background(12, 16, 24)

            if (sketch.millis() > nextReseed) seedCities()

            for (let i = 0; i < cities.length; i++) {
                cities[i].x += Math.sin(time * 0.6 + i) * 0.15
                cities[i].y += Math.cos(time * 0.5 + i * 1.3) * 0.15
                cities[i].x = sketch.constrain(cities[i].x, width * 0.08, width * 0.92)
                cities[i].y = sketch.constrain(cities[i].y, height * 0.1, height * 0.9)
            }

            if (sketch.frameCount % 20 === 0) {
                tour = twoOpt(cities, nearestNeighborTour(cities))
            }

            drawProgress = Math.min(tour.length, drawProgress + 0.08)

            sketch.noFill()
            sketch.stroke(70, 180, 210, 180)
            sketch.strokeWeight(1.6)
            sketch.beginShape()
            for (let i = 0; i <= Math.floor(drawProgress); i++) {
                const city = cities[tour[i % tour.length]]
                sketch.vertex(city.x, city.y)
            }
            if (drawProgress >= tour.length) {
                const first = cities[tour[0]]
                sketch.vertex(first.x, first.y)
            }
            sketch.endShape()

            const glowIndex = Math.floor(drawProgress) % tour.length
            for (let i = 0; i < cities.length; i++) {
                const city = cities[i]
                const active = tour[glowIndex] === i
                sketch.noStroke()
                sketch.fill(active ? sketch.color(255, 170, 70) : sketch.color(230, 236, 245))
                sketch.circle(city.x, city.y, active ? 8 : 5)
            }
        }
    }, container)

    return () => {
        observer?.disconnect()
        instance.remove()
    }
}
