import {colors} from './mod.ts'
/**
 * Builds the ascii logo. Formatting happens on each call so it honors the current color setting
 * @returns the colorized logo
 */
export function logo(): string {
  const bold = colors.bold
  return [
       bold(colors.yellow('                                                                ,,,,,           '))
,      bold(colors.yellow('                                                               ,,,,,,,          '))
,      bold(colors.yellow('                                                              ,,,,,,,,,         '))
,      bold(colors.yellow('                                                             ,,,,,,,,,,,        '))
,      bold(colors.yellow('                                                         ,,,,,,,,,,,,,,,,,,     '))
,      bold(colors.yellow('                                                    ,,,,,,,,,,,,,,,,,,,,,,,,,,,,'))
,      bold(colors.yellow('                                                    ,,,,,,,,,,,,,,,,,,,,,,,,,,,,'))
,      bold(colors.yellow('                                                         ,,,,,,,,,,,,,,,,,,     '))
,      bold(colors.yellow('                                                             ,,,,,,,,,,,        '))
,      bold(colors.yellow('                                                              ,,,,,,,,,         '))
, bold('@@@@@@@@     @@@@@@@@@@@@         @@@@@@@@@@@@@') + bold(colors.yellow('                ,,,,,,,          '))
, bold('@@@@@@@@  @@@@@@@@@@@@@@@@@@   @@@@@@@@@@@@@@@@@@@') + bold(colors.yellow('              ,,,,,           '))
, bold('@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@                             ')
, bold('@@@@@@@@@@           @@@@@@@@@@@           @@@@@@@@@                            ')
, bold('@@@@@@@@@             @@@@@@@@@             @@@@@@@@                            ')
, bold('@@@@@@@@@             @@@@@@@@@             @@@@@@@@                            ')
, bold('@@@@@@@@@             @@@@@@@@@             @@@@@@@@                            ')
, bold('@@@@@@@@@             @@@@@@@@@             @@@@@@@@                            ')
, bold('@@@@@@@@@             @@@@@@@@@             @@@@@@@@                            ')
, bold('@@@@@@@@@             @@@@@@@@@             @@@@@@@@                            ')
, bold('@@@@@@@@@             @@@@@@@@@             @@@@@@@@                            ')
, bold('@@@@@@@@@             @@@@@@@@@             @@@@@@@@                            ')
, bold('@@@@@@@@@             @@@@@@@@@             @@@@@@@@                            ')
  ].join('\n')
}
