import p5 from "p5"

type Point = { x: number; y: number }
type Triangle = [Point, Point, Point]
type Edge = [Point, Point]

const pointKey = (p: Point): string => `${p.x.toFixed(3)},${p.y.toFixed(3)}`

const edgeKey = (edge: Edge): string => {
    const a = pointKey(edge[0])
    const b = pointKey(edge[1])
    return a < b ? `${a}|${b}` : `${b}|${a}`
}

const circumcircle = (t: Triangle) => {
    const [a, b, c] = t
    const d = 2 * (a.x * (b.y - c.y) + b.x * (c.y - a.y) + c.x * (a.y - b.y))
    if (Math.abs(d) < 1e-9) {
        return { x: a.x, y: a.y, r2: Number.POSITIVE_INFINITY }
    }

    const a2 = a.x * a.x + a.y * a.y
    const b2 = b.x * b.x + b.y * b.y
    const c2 = c.x * c.x + c.y * c.y
    const x = (a2 * (b.y - c.y) + b2 * (c.y - a.y) + c2 * (a.y - b.y)) / d
    const y = (a2 * (c.x - b.x) + b2 * (a.x - c.x) + c2 * (b.x - a.x)) / d
    const r2 = (x - a.x) ** 2 + (y - a.y) ** 2
    return { x, y, r2 }
}

/** Bowyer–Watson Delaunay triangulation of a point set. */
const delaunay = (points: Point[], width: number, height: number): Triangle[] => {
    const margin = Math.max(width, height) * 2
    const superTriangle: Triangle = [
        { x: -margin, y: -margin },
        { x: width * 0.5, y: height + margin * 2 },
        { x: width + margin, y: -margin },
    ]

    let triangles: Triangle[] = [superTriangle]

    for (const point of points) {
        const bad: Triangle[] = []
        for (const triangle of triangles) {
            const circle = circumcircle(triangle)
            const dx = point.x - circle.x
            const dy = point.y - circle.y
            if (dx * dx + dy * dy <= circle.r2) bad.push(triangle)
        }

        const edgeCounts = new Map<string, Edge>()
        const seen = new Map<string, number>()
        for (const triangle of bad) {
            const edges: Edge[] = [
                [triangle[0], triangle[1]],
                [triangle[1], triangle[2]],
                [triangle[2], triangle[0]],
            ]
            for (const edge of edges) {
                const key = edgeKey(edge)
                seen.set(key, (seen.get(key) || 0) + 1)
                edgeCounts.set(key, edge)
            }
        }

        const polygon: Edge[] = []
        for (const [key, edge] of edgeCounts) {
            if (seen.get(key) === 1) polygon.push(edge)
        }

        triangles = triangles.filter(triangle => !bad.includes(triangle))
        for (const [a, b] of polygon) {
            triangles.push([a, b, point])
        }
    }

    const superKeys = new Set(superTriangle.map(pointKey))
    return triangles.filter(
        triangle => !triangle.some(point => superKeys.has(pointKey(point))),
    )
}

/** Softly drifting Delaunay mesh with hue shifting fills. */
export function mount(container: HTMLElement): () => void {
    let observer: ResizeObserver | null = null
    let points: Array<Point & { vx: number; vy: number; seed: number }> = []
    let mesh: Triangle[] = []
    let lastBuild = 0

    const instance = new p5(sketch => {
        const seedPoints = (count: number) => {
            const { width, height } = sketch
            points = Array.from({ length: count }, (_, i) => ({
                x: sketch.random(width * 0.08, width * 0.92),
                y: sketch.random(height * 0.08, height * 0.92),
                vx: sketch.random(-0.35, 0.35),
                vy: sketch.random(-0.35, 0.35),
                seed: i * 17.13,
            }))
        }

        const rebuild = () => {
            mesh = delaunay(
                points.map(p => ({ x: p.x, y: p.y })),
                sketch.width,
                sketch.height,
            )
            lastBuild = sketch.millis()
        }

        const fit = () => {
            const width = Math.max(1, Math.floor(container.clientWidth))
            const height = Math.max(1, Math.floor(container.clientHeight))
            sketch.resizeCanvas(width, height)
            const count = Math.max(12, Math.floor((width * height) / 18000))
            seedPoints(count)
            rebuild()
        }

        sketch.setup = () => {
            sketch.createCanvas(1, 1)
            sketch.pixelDensity(Math.min(2, window.devicePixelRatio || 1))
            sketch.colorMode(sketch.HSB, 360, 100, 100, 100)
            fit()
            observer = new ResizeObserver(() => fit())
            observer.observe(container)
        }

        sketch.draw = () => {
            const { width, height } = sketch
            const time = sketch.millis() / 1000
            sketch.background(220, 28, 8)

            for (const point of points) {
                point.vx += Math.sin(time * 0.7 + point.seed) * 0.01
                point.vy += Math.cos(time * 0.6 + point.seed * 1.3) * 0.01
                point.x += point.vx
                point.y += point.vy

                if (point.x < width * 0.05 || point.x > width * 0.95) point.vx *= -1
                if (point.y < height * 0.05 || point.y > height * 0.95) point.vy *= -1
                point.x = sketch.constrain(point.x, width * 0.04, width * 0.96)
                point.y = sketch.constrain(point.y, height * 0.04, height * 0.96)
                point.vx *= 0.99
                point.vy *= 0.99
            }

            if (sketch.millis() - lastBuild > 80) rebuild()

            for (const triangle of mesh) {
                const [a, b, c] = triangle
                const cx = (a.x + b.x + c.x) / 3
                const cy = (a.y + b.y + c.y) / 3
                const hue =
                    (sketch.map(cx, 0, width, 10, 320) +
                        sketch.map(cy, 0, height, 0, 80) +
                        time * 18) %
                    360
                const area =
                    Math.abs(a.x * (b.y - c.y) + b.x * (c.y - a.y) + c.x * (a.y - b.y)) /
                    2
                const brightness = sketch.constrain(
                    sketch.map(area, 0, width * height * 0.05, 88, 45),
                    40,
                    90,
                )

                sketch.noStroke()
                sketch.fill(hue, 72, brightness, 78)
                sketch.triangle(a.x, a.y, b.x, b.y, c.x, c.y)

                sketch.stroke(hue, 40, 100, 35)
                sketch.strokeWeight(0.7)
                sketch.noFill()
                sketch.triangle(a.x, a.y, b.x, b.y, c.x, c.y)
            }

            sketch.noStroke()
            for (const point of points) {
                sketch.fill((time * 40 + point.seed * 10) % 360, 20, 100, 90)
                sketch.circle(point.x, point.y, 3.2)
            }
        }
    }, container)

    return () => {
        observer?.disconnect()
        instance.remove()
    }
}
