import { describe, expect, test } from 'bun:test'

import { LIMITS, startingSkills } from 'kehikot-module-protocol'

import { MANIFEST } from '../doors.ts'
import { OFFERED, fill, serveFrom, skillAt, skillDeclarations, skillTemplate, skillText } from '../skills.ts'
import { PAGE_SKILLS } from '../skills-offered.ts'

describe('the skills', () => {
  test('each is a person-only skill whose text names this module\'s real origin', () => {
    serveFrom('http://127.0.0.1:9573')
    for (const one of OFFERED) {
      const text = skillText(one.name)!
      expect(text).toContain('disable-model-invocation: true')
      expect(text).toContain('http://127.0.0.1:9573')
      expect(text).not.toMatch(/\{\{(origin|version)\}\}/)
    }
  })

  test('a moved port is a new version, so an installed copy is brought level', () => {
    const template = skillTemplate(OFFERED[0].name)!
    expect(fill(template, 'http://127.0.0.1:9500').version).not.toBe(fill(template, 'http://127.0.0.1:9510').version)
    serveFrom('http://127.0.0.1:9500')
    const before = skillDeclarations()[0]!.version
    serveFrom('http://127.0.0.1:9510')
    expect(skillDeclarations()[0]!.version).not.toBe(before)
  })

  for (const { name } of OFFERED) {
    test(`${name} works from every agent module: only the syntax each translates, and the tools by what they do`, () => {
      /*
       * Claude Code runs it as written; Codex, Antigravity, Vibe and OpenCode each translate a Claude Code skill
       * (front matter, one `!`command`` line run first, `$ARGUMENTS`, `/name`). So the text keeps to exactly that: no
       * second loaded command, no Claude-only variable, and every step names the tools by their bare names, which the
       * Map's door serves to every program alike.
       */
      const text = skillText(name)!
      expect(text.match(/^!`[^`]+`\s*$/gm)?.length).toBe(1)
      expect(text).not.toContain('${CLAUDE_')
      expect(text).toContain('$ARGUMENTS')
      const body = text.slice(text.indexOf('---', 3) + 3)
      /* A prefix is named once, as an example of how a program may show the tools; no step depends on it. */
      expect(body.match(/mcp__/g)?.length).toBe(1)
      for (const tool of ['read_map', 'link_spaces', 'my_place']) expect(body).toContain(`\`${tool}\``)
      expect(body).toContain('Every agent program Kehikot runs reaches them the same way')
    })
  }

  test('order-sub-spaces fills the Map’s blank: marked starts, served so, and the page lists it', () => {
    expect(startingSkills(MANIFEST).map((one) => one.name)).toEqual(['order-sub-spaces'])
    expect(startingSkills(PAGE_SKILLS).map((one) => one.name)).toEqual(['order-sub-spaces'])
    expect(skillDeclarations().find((one) => one.name === 'design-flow')).not.toHaveProperty('starts')
    expect(skillAt('/kehikot/skills/order-sub-spaces.md')?.text).toContain('name: order-sub-spaces')
  })

  test('order-sub-spaces names the practice it follows, keeps to Kehikot’s own rules, and says how to undo', () => {
    const text = skillText('order-sub-spaces')!
    for (const source of ['Kahn', 'Critical Path Method', 'Boehm', 'Cockburn', 'Reinertsen', 'INVEST']) expect(text).toContain(source)
    expect(text).toContain('/kehikko-structure-spaces')
    expect(text).toContain('You never make up, rename, merge or remove a sub-space')
    expect(text).toContain('at every depth')
    expect(text).toContain('Take back')
    expect(text).toContain('There is no single press that takes back the whole pass')
    /* The why it writes fits the host's limit on a link's why. */
    expect(text).toContain(`at most ${LIMITS.SPACE_LINK_WHY} characters`)
  })

  test('only a loopback origin is said', () => {
    expect(() => serveFrom('https://elsewhere.test')).toThrow()
  })
})
