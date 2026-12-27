import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { expect, it } from 'vitest'

const generator = fileURLToPath(new URL('../public/manifest.js', import.meta.url))

const packages = [
  { browser: 'chrome', minName: 1, maxName: 75, maxDescription: 132 },
  { browser: 'firefox', minName: 2, maxName: 45, maxDescription: 250 }
].map(limits => {
  const json = execFileSync(process.execPath, [generator, limits.browser], { encoding: 'utf8' })
  const { name, description } = JSON.parse(json) as { name: string, description: string }
  return { ...limits, name, description }
})

it.each(packages)('fits the $browser store limits for manifest metadata', ({ name, description, minName, maxName, maxDescription }) => {
  expect([...name.trim()].length).toBeGreaterThanOrEqual(minName)
  expect([...name].length).toBeLessThanOrEqual(maxName)
  expect(description.trim()).not.toBe('')
  expect([...description].length).toBeLessThanOrEqual(maxDescription)
})

it.each(packages)('identifies the player and free listening in the $browser listing', ({ name, description }) => {
  expect(name).toMatch(/^VK Audiopad\b/)
  expect(`${name} ${description}`).toMatch(/бесплатн/iu)
})

it('uses browser-specific store descriptions', () => {
  const descriptions = packages.map(({ description }) => description.trim())
  expect(new Set(descriptions).size).toBe(packages.length)
})
