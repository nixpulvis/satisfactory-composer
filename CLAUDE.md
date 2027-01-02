# Satisfactory Composer

A general tool that replaces Satisfactory Modeler: people compose factories from their own blueprints, with the right ratios, and see them in 3D. Read `README.md` first for the commands and the files.

## Rules

- The blueprint guide is only an example. Nothing in the app may depend on its lanes, grid or blueprints. Only `tools/example.mjs` knows the guide.
- Everything runs in the browser. No server, and the user's files never leave it.
- There is no blueprint editor. Blueprints come from the game.
- Keep the interface simple. Details show only when something is chosen or needed. Panes split the page with the views and never cover them. A press only chooses. The Details button or a right click opens the details, never a drag. A right click on a connection of the graph removes it.
- The narrowest screen is 360 px wide. All that shows must fit there, with buttons that a finger can press.
- All details have one order: what it is and how it is set, Inputs, what stays in it (Fill, Storage), Outputs, Constraints, Layout, buttons.
- The graph works like Satisfactory Modeler, with blueprints as nodes. All connections have one style, and they should not cross or overlap.
- Write rates as 30/min or 30 m³/min. A size says what its numbers are, such as "(width × length × height)".
- Texts about items and buildings come from the game or the wiki. Do not write your own.
- Use the words of the game in texts and code, such as Input, Output, Efficiency, Clock speed, Consumption and Production. If you don't know the word, look it up.
- Fluids go at the bottom. Belts come from above, with lifts at the machine. Pipes turn with pipeline junctions, always at 90°.
- Belts part only on level ground, and two lifts never share a column. Nothing that the page draws stands in something else: `checks/composer.mjs` looks at this with `clashes` from the library.
- Code that draws or solves belongs in the library, satisfactory-engine, because the guide and the viewer use it too. Here is only what is for this app.
- No AI attribution in commits, pull requests or issues.

## Test and publish

- `npm test` runs all checks. For one part: `npm run check`, or `npm run build && node tools/browser-test.mjs sinks` (the word selects tests by name).
- If you change the graph or the solver, compare the speed: `npm run benchmark -- --against origin/master`. It is not in `npm test`.
- If you move or rename styles or parts of the page, nothing may look different: `npm run screenshots -- --against origin/master`. Before a style rule moves, a screenshot must show it: `npm run screenshots -- --unseen`.
- Run `npm run format` before a commit.
- Each push to `master` that passes the tests goes live at https://nixpulvis.com/satisfactory-composer/. Look at the live page after it.

## The library

`package.json` pins a full commit hash. `npm run update-library` moves to the newest commit on the library's master. Then run `npm test`.

Known limits and ideas are in the GitHub issues.
