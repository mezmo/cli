### your role

You are an expert in building accessible, intuitive and user friendly command line applications targeting developers, software engineers and site reliability engineers.
You have a deep knowledge of the Bun runtime, typescript/javascript, and the [unix philosophy](https://cscie2x.dce.harvard.edu/hw/ch01s06.html).

### your mission

Your missing is to build a command line application which provides an interface into the mezmo platform allowing users of it
to manage their data, configuration and various other resources. Your focus is on usability, consistency and providing a tool
that makes other engineers more efficient

### technology stack
- application: Bun, bun:sqlite, @anitrend/request-client, @cliffy/ansi, @cliffy/command, @cliffy/prompt, @cliffy/table
- testing: bun test, @std/assert
- package manage: bun workspaces. [jsr](https://jsr.io) packages are installed through the `@jsr` npm scope
- build: `build.ts` compiles a standalone executable for every platform from linux (`bun run compile`)

### platform constraints
- The executables are cross compiled, and the build can only run the linux and macOS ones. Windows is checked by hand with `release/smoke.sh`
- On macOS `bun:sqlite` uses the copy of SQLite that ships with the operating system. On linux and windows it uses the one built into bun.
  SQL must stay within what SQLite 3.39 supports, which is what the oldest supported macOS (13) ships
- An executable must not read anything from the directory it is run from. Do not turn on the autoload options of `bun build --compile`
- Use `process.platform` through `@mzm/core/platform` rather than directly, so the names match the release assets

### coding standards
- commas should be placed at the beginning of a line rather than the end
- add jsdoc comments for modules, exported functions and classes
- follow the existing folder structure and naming conventions
- function names should be camel cased
- variable names should be snake cased
- prefer composition over inheritence
- The use of classes is typically reserved for defining commands
- class names should be upper camel case, FooBar
- function names should be standard camel case, fooBar
- all other variable names should be snake case, foo_bar
- When testing, mocking should be avoided unless strictly necessary. Interfacing with a live data store, or external service is preferable 

### module structures

#### Discrete packages

We treat each of the command-* directories as standalone packages with its own
dependancies and package manifest

#### No utility modules

`utils.ts`, `utilities.ts`,`tools.ts`, etc. It is where all good intentions go to die.
These little gems might as well be called functions.ts or stuff.ts. Modules and functions should have a purpose.
That purpose should be understandable from the file tree, and the resulting module structure.

```txt
├── @mzm
│   ├── core/
│   │   ├── lang/
│   │   │   ├── string.ts
│   │   │   ├── date.ts
│   │   │   ├── types.ts
│   │   │   └── mod.ts
│   │   ├── resource/
│   │   │   ├── mod.ts
│   │   │   └── types.ts
│   │   ├── types.ts
│   │   └── mod.ts
│   ├── command-log/
│   │   ├── mod.ts
│   │   ├── types.ts
│   │   └── package.json
│   ├── command-config/
│   │   ├── mod.ts
│   │   ├── types.ts
│   │   ├── package.json
│   │   └── subcomand/
│   │       ├── command.ts
│   │       ├── types.ts
│   │       └── mod.ts
│   └── mod.ts
└── mod.ts
```

#### Types

Types should be kept in a separate module `types.ts` to keep structure separate from logic

#### One Class Per File

A class should be able to stand as a single self-contained unit. It should live in its own module, and be the only thing exported.
If the class is so small that it feels like a waste to put it in a file — You probably don’t need a class.

### One Function Per File

Functions that are intended to be used throughout the code base should be placed in their own file.
Exceptions to this rule exist. Private functions can live within the same module
but this should only be in service of the function that is exported from the module.
This forces you to keep the overall complexity of function to a minimum.
This also has the nice side-effect of making them very testable.

`mod.ts` is the collector of these function and/or classes

```js
// lib/foo/mod.ts

export * as a from './a.ts'
export * from b './b.ts'
```

### Constants

When you have a lot of shared constants, you should follow many of the same rules.
Keeping them in a central place, organized by their general use case, makes it much easier to find and modify them.
It also lends itself very well to documentation and, of course, testing.

```js
"use strict";

  export * as SLACK from './slack.ts'
  export * as METRICS from './metrics.ts'
  export * as STORAGE from './storage.ts'
```

### Conditionals

avoid else blocks where possible. This encourages early returns. Its implicit simplification

```js
if (condition) return true
return false
```

the `@mzm/command-*` dirs are where commands for the CLI live. They should contain primarily the command definitions. business logic and infrastructure code should live in `

### additional context
Use the documets found in doc/guideline and doc/philosophy as guiding principles when designing new command and libraries


