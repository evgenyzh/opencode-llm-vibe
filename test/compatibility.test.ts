import { readFileSync } from "node:fs"
import { describe, expect, it } from "vitest"

const pkg = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8")) as {
  dependencies?: Record<string, string>
  devDependencies: Record<string, string>
  peerDependencies: Record<string, string>
}

describe("OpenCode runtime packages", () => {
  it("keeps host packages out of dependencies so OpenCode supplies one runtime copy", () => {
    expect(pkg.dependencies?.["@opencode/plugin"]).toBeUndefined()
    expect(pkg.devDependencies["@opencode/plugin"]).toBe("2.4.2")
    expect(pkg.devDependencies["@opencode/client"]).toBe("2.4.2")
    expect(pkg.devDependencies["@opencode/theme"]).toBe("2.4.2")
  })

  it("declares the OpenTUI generation required by OpenCode 2.4", () => {
    expect(pkg.peerDependencies["@opentui/core"]).toBe(">=0.9.4")
    expect(pkg.peerDependencies["@opentui/solid"]).toBe(">=0.9.4")
    expect(pkg.devDependencies["@opentui/core"]).toBe("0.9.9")
    expect(pkg.devDependencies["@opentui/solid"]).toBe("0.9.9")
  })
})
