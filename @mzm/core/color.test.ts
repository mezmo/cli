import {test} from 'bun:test'
import {assertEquals} from '@std/assert'
import {colors} from '@cliffy/ansi/colors'
import {shouldColor, configureColor} from './color.ts'

test('shouldColor', () => {
  assertEquals(shouldColor({}, true), true, 'enabled for a terminal')
  assertEquals(shouldColor({}, false), false, 'disabled when output is redirected')
  assertEquals(shouldColor({NO_COLOR: '1'}, true), false, 'NO_COLOR disables color for a terminal')
  assertEquals(shouldColor({NO_COLOR: ''}, true), true, 'an empty NO_COLOR is ignored')
})

test('configureColor', () => {
  const previous = colors.getColorEnabled()
  try {
    assertEquals(configureColor(false), false)
    assertEquals(colors.red('plain'), 'plain', 'no escape codes when disabled')
    assertEquals(configureColor(true), true)
    assertEquals(colors.red('plain'), '\x1b[31mplain\x1b[39m', 'escape codes when enabled')
  } finally {
    colors.setColorEnabled(previous)
  }
})
