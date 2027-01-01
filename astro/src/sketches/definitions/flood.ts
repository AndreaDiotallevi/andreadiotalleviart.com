import p5 from "p5"

type Cell = {
    wall: boolean
    filled: boolean
    hue: number
    age: number
}

/** Animated multi-source flood fill across a walled grid. */
export function mount(container: HTMLElement): () => void {
    let observer: ResizeObserver | null = null
    let cols = 0
    let rows = 0
    let cellSize = 12
    let grid: Cell[] = []
    let queue: number[] = []
    let nextBurst = 0
    let hueBase = 180

    const instance = new p5(sketch => {
        const indexOf = (x: number, y: number) => y * cols + x

        const inBounds = (x: number, y: number) => x >= 0 && y >= 0 && x < cols && y < rows

        const resetGrid = () => {
            grid = Array.from({ length: cols * rows }, () => ({
                wall: false,
                filled: false,
                hue: 0,
                age: 0,
            }))

            for (let y = 0; y < rows; y++) {
                for (let x = 0; x < cols; x++) {
                    const edge = x === 0 || y === 0 || x === cols - 1 || y === rows - 1
                    const maze =
                        !edge &&
                        ((x % 5 === 0 && y % 4 !== 0) || (y % 6 === 0 && x % 3 !== 0))
                    grid[indexOf(x, y)].wall = edge || maze
                }
            }

            queue = []
            nextBurst = sketch.millis()
        }

        const seedFlood = () => {
            hueBase = (hueBase + sketch.random(40, 90)) % 360
            const open: number[] = []
            for (let i = 0; i < grid.length; i++) {
                if (!grid[i].wall) {
                    grid[i].filled = false
                    grid[i].age = 0
                    open.push(i)
                }
            }
            if (!open.length) return

            const seeds = Math.max(1, Math.floor(open.length / 180))
            for (let i = 0; i < seeds; i++) {
                const pick = open[Math.floor(sketch.random(open.length))]
                grid[pick].filled = true
                grid[pick].hue = (hueBase + i * 28) % 360
                grid[pick].age = 1
                queue.push(pick)
            }
            nextBurst = sketch.millis() + 7000
        }

        const fit = () => {
            const width = Math.max(1, Math.floor(container.clientWidth))
            const height = Math.max(1, Math.floor(container.clientHeight))
            sketch.resizeCanvas(width, height)
            cellSize = Math.max(8, Math.floor(Math.min(width, height) / 28))
            cols = Math.max(8, Math.floor(width / cellSize))
            rows = Math.max(8, Math.floor(height / cellSize))
            resetGrid()
            seedFlood()
        }

        sketch.setup = () => {
            sketch.createCanvas(1, 1)
            sketch.pixelDensity(Math.min(2, window.devicePixelRatio || 1))
            sketch.colorMode(sketch.HSB, 360, 100, 100, 100)
            sketch.noStroke()
            fit()
            observer = new ResizeObserver(() => fit())
            observer.observe(container)
        }

        sketch.draw = () => {
            sketch.background(220, 18, 7)

            const steps = Math.max(4, Math.floor(cols * rows * 0.01))
            for (let step = 0; step < steps && queue.length; step++) {
                const current = queue.shift()
                if (current === undefined) break
                const x = current % cols
                const y = Math.floor(current / cols)
                const neighbors = [
                    [x + 1, y],
                    [x - 1, y],
                    [x, y + 1],
                    [x, y - 1],
                ]

                for (const [nx, ny] of neighbors) {
                    if (!inBounds(nx, ny)) continue
                    const ni = indexOf(nx, ny)
                    const cell = grid[ni]
                    if (cell.wall || cell.filled) continue
                    cell.filled = true
                    cell.hue = (grid[current].hue + 2.4) % 360
                    cell.age = 1
                    queue.push(ni)
                }
            }

            if (!queue.length && sketch.millis() > nextBurst) seedFlood()

            const offsetX = (sketch.width - cols * cellSize) / 2
            const offsetY = (sketch.height - rows * cellSize) / 2

            for (let y = 0; y < rows; y++) {
                for (let x = 0; x < cols; x++) {
                    const cell = grid[indexOf(x, y)]
                    if (cell.wall) {
                        sketch.fill(220, 10, 18, 100)
                    } else if (cell.filled) {
                        cell.age += 0.02
                        const brightness = sketch.constrain(78 - cell.age * 4, 35, 85)
                        sketch.fill(cell.hue, 70, brightness, 95)
                    } else {
                        sketch.fill(220, 12, 12, 100)
                    }
                    sketch.rect(
                        offsetX + x * cellSize,
                        offsetY + y * cellSize,
                        cellSize - 1,
                        cellSize - 1,
                    )
                }
            }
        }
    }, container)

    return () => {
        observer?.disconnect()
        instance.remove()
    }
}
