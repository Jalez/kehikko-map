import { describe, expect, test } from 'bun:test'

import { startingSkills } from 'kehikot-module-protocol'

import { MANIFEST } from '../doors.ts'
import { OFFERED, fill, serveFrom, skillAt, skillDeclarations, skillTemplate, skillText } from '../skills.ts'
import { HOST_ROADMAP_SKILL } from '../skills-offered.ts'
import { nextStepSaid } from '../src/map.ts'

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

  test('the blank is filled by the host’s kehikko-spaces skill: the page names it, the Map neither declares nor serves it', () => {
    /* The Map is only a view of the flow: ordering sub-spaces is Kehikot's own skill, which works without the Map. */
    expect(nextStepSaid('Developing', null, true)).toContain(`/${HOST_ROADMAP_SKILL} (or $${HOST_ROADMAP_SKILL})`)
    expect(HOST_ROADMAP_SKILL).toBe('kehikko-spaces')
    expect(startingSkills(MANIFEST)).toEqual([])
    expect(skillDeclarations().map((one) => one.name)).not.toContain(HOST_ROADMAP_SKILL)
    expect(skillAt(`/kehikot/skills/${HOST_ROADMAP_SKILL}.md`)).toBeNull()
    expect(skillAt('/kehikot/skills/order-sub-spaces.md')).toBeNull()
  })

  test('only a loopback origin is said', () => {
    expect(() => serveFrom('https://elsewhere.test')).toThrow()
  })
})
