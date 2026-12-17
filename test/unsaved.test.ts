import { expect, test } from 'bun:test'
import { Glob } from 'bun'
import { join } from 'node:path'


/** Every file of the page with a field in it, the bare component aside. */
async function withFields(): Promise<string[]> {
  const root = join(import.meta.dir, '..', 'src')
  const found: string[] = []
  for await (const file of new Glob('**/*.tsx').scan(root)) {
    if (file.startsWith('components/ui/')) continue
    if (/<(Input|Textarea|input|textarea|select)\b|contentEditable/.test(await Bun.file(join(root, file)).text())) found.push(file)
  }
  return found.sort()
}

test('the only fields are the two that `src/unsaved.ts` accounts for', async () => {
  expect(await withFields()).toEqual(['node-menu.tsx', 'section-head.tsx'])
})
